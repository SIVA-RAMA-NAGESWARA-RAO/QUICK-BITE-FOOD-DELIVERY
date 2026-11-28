import { db } from "@/db";
import { menuItems, restaurants } from "@/db/schema";
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { ApiError, Validator, type Session } from "./core";
import { created, idParam, me, ok, pageOf, paging, type Ctx } from "./ctx";

type R = typeof restaurants.$inferSelect;
type M = typeof menuItems.$inferSelect;

export const toRestaurant = (r: R) => ({ id: r.id, name: r.name, description: r.description, cuisine: r.cuisine, city: r.city, address: r.address, imageUrl: r.imageUrl, ownerId: r.ownerId, open: r.open, rating: r.rating, deliveryFee: r.deliveryFee, avgDeliveryMinutes: r.avgDeliveryMinutes });
export const toItem = (m: M) => ({ id: m.id, restaurantId: m.restaurantId, name: m.name, description: m.description, price: m.price, category: m.category, veg: m.veg, available: m.available, imageUrl: m.imageUrl });

async function findRestaurant(id: number) {
  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, id));
  if (!r) throw ApiError.notFound(`Restaurant ${id} not found`);
  return r;
}
async function findItem(id: number) {
  const [m] = await db.select().from(menuItems).where(eq(menuItems.id, id));
  if (!m) throw ApiError.notFound(`Menu item ${id} not found`);
  return m;
}
const assertCanManage = (ownerId: number, u: Session) => {
  if (u.role !== "ADMIN" && ownerId !== u.userId) throw ApiError.forbidden("You can only manage your own restaurants");
};

export async function search(c: Ctx) {
  const { page, size, offset } = paging(c.query, 12);
  const q = c.query.get("q")?.trim();
  const city = c.query.get("city")?.trim();
  const cuisine = c.query.get("cuisine")?.trim();
  const conds: (SQL | undefined)[] = [];
  if (q) {
    const like = `%${q}%`;
    conds.push(or(ilike(restaurants.name, like), ilike(restaurants.cuisine, like), sql`exists (select 1 from ${menuItems} where ${menuItems.restaurantId} = ${restaurants.id} and ${menuItems.name} ilike ${like})`));
  }
  if (city) conds.push(sql`lower(${restaurants.city}) = ${city.toLowerCase()}`);
  if (cuisine) conds.push(sql`lower(${restaurants.cuisine}) = ${cuisine.toLowerCase()}`);
  if (c.query.get("openOnly") === "true") conds.push(eq(restaurants.open, true));
  const where = and(...conds);
  const sort = c.query.get("sort") ?? "rating";
  const order = sort === "fee" ? [asc(restaurants.deliveryFee), asc(restaurants.name)] : sort === "time" ? [asc(restaurants.avgDeliveryMinutes), asc(restaurants.name)] : sort === "name" ? [asc(restaurants.name)] : [desc(restaurants.rating), asc(restaurants.name)];
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(restaurants).where(where);
  const rows = await db.select().from(restaurants).where(where).orderBy(...order).limit(size).offset(offset);
  return ok(pageOf(rows.map(toRestaurant), page, size, n));
}

export const cuisines = async () => ok((await db.selectDistinct({ v: restaurants.cuisine }).from(restaurants).orderBy(restaurants.cuisine)).map((r) => r.v));
export const cities = async () => ok((await db.selectDistinct({ v: restaurants.city }).from(restaurants).orderBy(restaurants.city)).map((r) => r.v));
export const getRestaurant = async (c: Ctx) => ok(toRestaurant(await findRestaurant(idParam(c))));

export async function menu(c: Ctx) {
  const id = idParam(c);
  await findRestaurant(id);
  const rows = await db.select().from(menuItems).where(eq(menuItems.restaurantId, id)).orderBy(asc(menuItems.category), asc(menuItems.name));
  return ok(rows.map(toItem));
}

export async function mine(c: Ctx) {
  const u = me(c);
  const rows = await db.select().from(restaurants).where(u.role === "ADMIN" ? undefined : eq(restaurants.ownerId, u.userId)).orderBy(restaurants.name);
  return ok(rows.map(toRestaurant));
}

function restaurantInput(b: Record<string, unknown>) {
  const v = new Validator(b);
  const out = {
    name: v.str("name", { max: 120 }),
    description: v.str("description", { max: 600, optional: true }) || null,
    cuisine: v.str("cuisine", { max: 60 }),
    city: v.str("city", { max: 60 }),
    address: v.str("address", { max: 240 }),
    imageUrl: v.str("imageUrl", { max: 500, optional: true }) || null,
    deliveryFee: v.num("deliveryFee", { min: 0, max: 500 }),
    avgDeliveryMinutes: v.num("avgDeliveryMinutes", { min: 5, max: 180, int: true }),
    open: v.bool("open"),
    ownerId: v.num("ownerId", { optional: true, int: true }),
  };
  v.done();
  return out;
}

export async function createRestaurant(c: Ctx) {
  const u = me(c);
  const { open, ownerId, ...rest } = restaurantInput(c.body);
  const [r] = await db.insert(restaurants).values({ ...rest, open: open ?? true, ownerId: u.role === "ADMIN" && ownerId ? ownerId : u.userId }).returning();
  return created(toRestaurant(r), "Restaurant created");
}

export async function updateRestaurant(c: Ctx) {
  const u = me(c);
  const r = await findRestaurant(idParam(c));
  assertCanManage(r.ownerId, u);
  const { open, ownerId, ...rest } = restaurantInput(c.body);
  const [row] = await db.update(restaurants).set({ ...rest, ...(open !== undefined ? { open } : {}), ...(u.role === "ADMIN" && ownerId ? { ownerId } : {}) }).where(eq(restaurants.id, r.id)).returning();
  return ok(toRestaurant(row), "Restaurant updated");
}

export async function setOpen(c: Ctx) {
  const r = await findRestaurant(idParam(c));
  assertCanManage(r.ownerId, me(c));
  const v = new Validator(c.body);
  const open = v.bool("open", false);
  v.done();
  const [row] = await db.update(restaurants).set({ open }).where(eq(restaurants.id, r.id)).returning();
  return ok(toRestaurant(row), open ? "Restaurant is now open" : "Restaurant is now closed");
}

export async function deleteRestaurant(c: Ctx) {
  const r = await findRestaurant(idParam(c));
  assertCanManage(r.ownerId, me(c));
  await db.delete(menuItems).where(eq(menuItems.restaurantId, r.id));
  await db.delete(restaurants).where(eq(restaurants.id, r.id));
  return ok(null, "Restaurant deleted");
}

function itemInput(b: Record<string, unknown>) {
  const v = new Validator(b);
  const out = {
    name: v.str("name", { max: 120 }),
    description: v.str("description", { max: 400, optional: true }) || null,
    price: v.num("price", { min: 0.01, max: 100000 }),
    category: v.str("category", { max: 60 }),
    veg: v.bool("veg") ?? false,
    available: v.bool("available"),
    imageUrl: v.str("imageUrl", { max: 500, optional: true }) || null,
  };
  v.done();
  return out;
}

export async function addItem(c: Ctx) {
  const r = await findRestaurant(idParam(c));
  assertCanManage(r.ownerId, me(c));
  const { available, ...rest } = itemInput(c.body);
  const [m] = await db.insert(menuItems).values({ ...rest, available: available ?? true, restaurantId: r.id }).returning();
  return created(toItem(m), "Menu item added");
}

export async function updateItem(c: Ctx) {
  const m = await findItem(idParam(c, "itemId"));
  assertCanManage((await findRestaurant(m.restaurantId)).ownerId, me(c));
  const { available, ...rest } = itemInput(c.body);
  const [row] = await db.update(menuItems).set({ ...rest, ...(available !== undefined ? { available } : {}) }).where(eq(menuItems.id, m.id)).returning();
  return ok(toItem(row), "Menu item updated");
}

export async function setAvailability(c: Ctx) {
  const m = await findItem(idParam(c, "itemId"));
  assertCanManage((await findRestaurant(m.restaurantId)).ownerId, me(c));
  const v = new Validator(c.body);
  const available = v.bool("available", false);
  v.done();
  const [row] = await db.update(menuItems).set({ available }).where(eq(menuItems.id, m.id)).returning();
  return ok(toItem(row), available ? "Item is available" : "Item marked sold out");
}

export async function deleteItem(c: Ctx) {
  const m = await findItem(idParam(c, "itemId"));
  assertCanManage((await findRestaurant(m.restaurantId)).ownerId, me(c));
  await db.delete(menuItems).where(eq(menuItems.id, m.id));
  return ok(null, "Menu item deleted");
}
