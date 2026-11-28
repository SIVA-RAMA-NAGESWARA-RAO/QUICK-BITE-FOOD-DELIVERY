import { db } from "@/db";
import { menuItems, orderEvents, orderItems, orders, promoCodes, restaurants } from "@/db/schema";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { ApiError, Validator, round2, type Session } from "./core";
import { created, idParam, me, ok, pageOf, paging, type Ctx } from "./ctx";
import { METHODS, chargePayment, refundByOrder, type Method } from "./payments";

type O = typeof orders.$inferSelect;
export const STATUSES = ["PENDING_PAYMENT", "PAYMENT_FAILED", "PLACED", "ACCEPTED", "REJECTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] as const;
type Status = (typeof STATUSES)[number];

/** Order state machine - identical to the Spring Boot OrderStatus enum. */
const NEXT: Record<Status, Status[]> = {
  PENDING_PAYMENT: ["PLACED", "PAYMENT_FAILED"],
  PAYMENT_FAILED: [],
  PLACED: ["ACCEPTED", "REJECTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  REJECTED: [],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};
const ACTIVE: Status[] = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"];
const REVENUE: Status[] = [...ACTIVE, "DELIVERED"];
const RESTAURANT_TARGETS: Status[] = ["ACCEPTED", "REJECTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"];
const INBOX = STATUSES.filter((s) => s !== "PENDING_PAYMENT" && s !== "PAYMENT_FAILED");

async function hydrate(rows: O[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [items, events] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(orderItems.id),
    db.select().from(orderEvents).where(inArray(orderEvents.orderId, ids)).orderBy(orderEvents.createdAt, orderEvents.id),
  ]);
  return rows.map((o) => ({
    id: o.id, orderNumber: o.orderNumber, status: o.status, customerId: o.customerId, customerName: o.customerName, restaurantId: o.restaurantId, restaurantName: o.restaurantName,
    items: items.filter((i) => i.orderId === o.id).map((i) => ({ menuItemId: i.menuItemId, name: i.name, unitPrice: i.unitPrice, quantity: i.quantity, lineTotal: i.lineTotal })),
    subtotal: o.subtotal, deliveryFee: o.deliveryFee, discount: o.discount, total: o.total, promoCode: o.promoCode, deliveryAddress: o.deliveryAddress, notes: o.notes,
    paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, paymentRef: o.paymentRef, estimatedDeliveryAt: o.estimatedDeliveryAt, createdAt: o.createdAt, updatedAt: o.updatedAt,
    timeline: events.filter((e) => e.orderId === o.id).map((e) => ({ status: e.status, actor: e.actor, note: e.note, at: e.createdAt })),
    nextStatuses: NEXT[o.status as Status],
  }));
}
const one = async (o: O) => (await hydrate([o]))[0];

async function event(orderId: number, status: Status, actor: string, note: string | null, extra: Partial<O> = {}) {
  await db.update(orders).set({ status, updatedAt: new Date(), ...extra }).where(eq(orders.id, orderId));
  await db.insert(orderEvents).values({ orderId, status, actor, note });
}

async function findOrder(id: number) {
  const [o] = await db.select().from(orders).where(eq(orders.id, id));
  if (!o) throw ApiError.notFound(`Order ${id} not found`);
  return o;
}

// ---- promo -----------------------------------------------------------------------------------------------------

async function evaluatePromo(code: string, subtotal: number) {
  const [p] = await db.select().from(promoCodes).where(sql`lower(${promoCodes.code}) = ${code.trim().toLowerCase()}`);
  if (!p || !p.active) throw ApiError.bad(`Promo code '${code.trim().toUpperCase()}' is not valid`);
  if (subtotal < p.minOrder) throw ApiError.bad(`Add items worth ${Math.ceil(p.minOrder - subtotal)} more to use ${p.code}`);
  return { code: p.code, description: p.description, discount: Math.min(round2((subtotal * p.percentOff) / 100), p.maxDiscount), subtotal };
}

export async function promoOffers() {
  return ok(await db.select().from(promoCodes).where(eq(promoCodes.active, true)).orderBy(promoCodes.code));
}

export async function promoValidate(c: Ctx) {
  const v = new Validator(c.body);
  const code = v.str("code");
  const subtotal = v.num("subtotal", { min: 0 });
  v.done();
  return ok(await evaluatePromo(code, subtotal), "Promo applied");
}

// ---- place order (saga: price -> persist -> pay -> PLACED) -------------------------------------------------------

export async function place(c: Ctx) {
  const user = me(c);
  const v = new Validator(c.body);
  const restaurantId = v.num("restaurantId", { int: true, min: 1 });
  const address = v.str("deliveryAddress", { min: 5, max: 300 });
  const method = v.oneOf("paymentMethod", METHODS) as Method;
  const upiId = v.str("upiId", { optional: true, max: 60 });
  const cardNumber = v.str("cardNumber", { optional: true, max: 25 });
  const promoCode = v.str("promoCode", { optional: true, max: 30 });
  const notes = v.str("notes", { optional: true, max: 300 });
  const key = v.str("idempotencyKey", { optional: true, max: 60 });
  const rawItems = Array.isArray(c.body.items) ? (c.body.items as Record<string, unknown>[]) : [];
  if (!rawItems.length) v.errors.push("items: must not be empty");
  if (rawItems.length > 30) v.errors.push("items: size must be at most 30");
  const qty = new Map<number, number>();
  rawItems.forEach((l, i) => {
    const id = Number(l?.menuItemId);
    const q = Number(l?.quantity);
    if (!Number.isInteger(id) || id <= 0) v.errors.push(`items[${i}].menuItemId: must not be null`);
    else if (!Number.isInteger(q) || q < 1 || q > 20) v.errors.push(`items[${i}].quantity: must be between 1 and 20`);
    else qty.set(id, (qty.get(id) ?? 0) + q);
  });
  v.done();

  if (key) {
    const [replay] = await db.select().from(orders).where(eq(orders.idempotencyKey, key));
    if (replay) {
      if (replay.customerId !== user.userId) throw ApiError.conflict("Idempotency key belongs to another customer");
      return created(await one(replay), "Order placed");
    }
  }

  const [r] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!r) throw ApiError.notFound(`Restaurant ${restaurantId} not found`);
  if (!r.open) throw ApiError.conflict(`${r.name} is currently closed`);
  const dishes = await db.select().from(menuItems).where(and(eq(menuItems.restaurantId, r.id), inArray(menuItems.id, [...qty.keys()])));
  if (dishes.length !== qty.size) throw ApiError.bad(`Some menu items do not belong to restaurant ${r.id}`);
  const lines = dishes.map((d) => {
    if (!d.available) throw ApiError.conflict(`'${d.name}' is sold out right now`);
    const q = qty.get(d.id)!;
    return { menuItemId: d.id, name: d.name, unitPrice: d.price, quantity: q, lineTotal: round2(d.price * q) };
  });
  const subtotal = round2(lines.reduce((a, l) => a + l.lineTotal, 0));
  const discount = promoCode ? (await evaluatePromo(promoCode, subtotal)).discount : 0;
  const total = Math.max(0, round2(subtotal + r.deliveryFee - discount));

  const [created0] = await db.insert(orders).values({
    customerId: user.userId, customerName: user.name, restaurantId: r.id, restaurantName: r.name, ownerId: r.ownerId, status: "PENDING_PAYMENT",
    subtotal, deliveryFee: r.deliveryFee, discount, total, promoCode: discount > 0 ? promoCode.toUpperCase() : null, deliveryAddress: address, notes: notes || null,
    paymentMethod: method, idempotencyKey: key || null, estimatedDeliveryAt: new Date(Date.now() + (r.avgDeliveryMinutes + 10) * 60_000),
  }).returning();
  await db.update(orders).set({ orderNumber: `QB${10000 + created0.id}` }).where(eq(orders.id, created0.id));
  await db.insert(orderItems).values(lines.map((l) => ({ ...l, orderId: created0.id })));
  await db.insert(orderEvents).values({ orderId: created0.id, status: "PENDING_PAYMENT", actor: user.name, note: "Order created, awaiting payment" });

  try {
    const pay = await chargePayment(user, { orderId: created0.id, amount: total, method, upiId, cardNumber, idempotencyKey: `order-${created0.id}` });
    await event(created0.id, "PLACED", "payment-service", `Payment ${pay.status.toLowerCase()} (${pay.transactionRef}). Waiting for the restaurant to accept`, { paymentStatus: pay.status, paymentRef: pay.transactionRef });
  } catch (e) {
    await event(created0.id, "PAYMENT_FAILED", "payment-service", e instanceof ApiError ? e.message : "Payment could not be completed", { paymentStatus: "FAILED" });
    throw e;
  }
  return created(await one(await findOrder(created0.id)), "Order placed");
}

// ---- transitions -----------------------------------------------------------------------------------------------

async function transition(id: number, target: Status, note: string | null, actor: Session, asCustomer: boolean) {
  const o = await findOrder(id);
  if (actor.role !== "ADMIN") {
    const okOwner = asCustomer ? o.customerId === actor.userId : o.ownerId === actor.userId;
    if (!okOwner) throw ApiError.forbidden(asCustomer ? "You can only cancel your own orders" : "This order belongs to another restaurant");
  }
  if (asCustomer && o.status !== "PLACED" && actor.role !== "ADMIN") throw ApiError.conflict("An order can only be cancelled before the restaurant accepts it");
  if (!NEXT[o.status as Status].includes(target)) throw ApiError.conflict(`Cannot move order from ${o.status} to ${target}. Allowed: [${NEXT[o.status as Status].join(", ")}]`);
  const refund = (target === "REJECTED" || target === "CANCELLED") && (o.paymentStatus === "SUCCESS" || o.paymentStatus === "AUTHORIZED");
  if (refund) await refundByOrder(id); // idempotent compensating action
  await event(id, target, actor.name, note, refund ? { paymentStatus: "REFUNDED" } : {});
  return ok(await one(await findOrder(id)));
}

const noteOf = (c: Ctx) => (typeof c.body.note === "string" && c.body.note.trim() ? c.body.note.trim().slice(0, 240) : null);

export const cancel = async (c: Ctx) => ({ ...(await transition(idParam(c), "CANCELLED", noteOf(c) ?? "Cancelled by customer", me(c), true)), message: "Order cancelled" });
export const accept = async (c: Ctx) => ({ ...(await transition(idParam(c), "ACCEPTED", "Restaurant accepted the order", me(c), false)), message: "Order accepted" });
export const reject = async (c: Ctx) => ({ ...(await transition(idParam(c), "REJECTED", noteOf(c) ?? "Restaurant could not take this order. Payment refunded", me(c), false)), message: "Order rejected and payment refunded" });

export async function updateStatus(c: Ctx) {
  const v = new Validator(c.body);
  const status = v.oneOf("status", STATUSES);
  v.done();
  if (!RESTAURANT_TARGETS.includes(status)) throw ApiError.bad(`Restaurants can set: [${RESTAURANT_TARGETS.join(", ")}]`);
  return { ...(await transition(idParam(c), status, noteOf(c), me(c), false)), message: "Status updated" };
}

// ---- queries ---------------------------------------------------------------------------------------------------

export async function getOrder(c: Ctx) {
  const u = me(c);
  const o = await findOrder(idParam(c));
  if (u.role !== "ADMIN" && o.customerId !== u.userId && o.ownerId !== u.userId) throw ApiError.forbidden("This order belongs to someone else");
  return ok(await one(o));
}

async function paged(c: Ctx, where: SQL | undefined, defSize: number) {
  const { page, size, offset } = paging(c.query, defSize);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(orders).where(where);
  const rows = await db.select().from(orders).where(where).orderBy(desc(orders.createdAt), desc(orders.id)).limit(size).offset(offset);
  return ok(pageOf(await hydrate(rows), page, size, n));
}

export const myOrders = (c: Ctx) => paged(c, eq(orders.customerId, me(c).userId), 10);
export const allOrders = (c: Ctx) => paged(c, c.query.get("status") ? eq(orders.status, c.query.get("status")!) : undefined, 20);

export function incoming(c: Ctx) {
  const u = me(c);
  const wanted = c.query.getAll("status").flatMap((s) => s.split(",")).filter((s): s is Status => (STATUSES as readonly string[]).includes(s));
  const statuses = wanted.length ? wanted : INBOX;
  return paged(c, and(u.role === "ADMIN" ? undefined : eq(orders.ownerId, u.userId), inArray(orders.status, statuses)), 20);
}

export async function analytics(c: Ctx) {
  const u = me(c);
  const scope = u.role === "ADMIN" ? undefined : eq(orders.ownerId, u.userId);
  const rows = await db.select({ status: orders.status, n: sql<number>`count(*)::int`, sum: sql<number>`coalesce(sum(${orders.total}),0)::float` }).from(orders).where(scope).groupBy(orders.status);
  const byStatus: Record<string, number> = {};
  let totalOrders = 0, activeOrders = 0, deliveredOrders = 0, revenue = 0, revenueOrders = 0;
  for (const r of rows) {
    byStatus[r.status] = r.n;
    totalOrders += r.n;
    if (ACTIVE.includes(r.status as Status)) activeOrders += r.n;
    if (r.status === "DELIVERED") deliveredOrders += r.n;
    if (REVENUE.includes(r.status as Status)) { revenue += r.sum; revenueOrders += r.n; }
  }
  const top = await db.select({ name: orderItems.name, quantity: sql<number>`sum(${orderItems.quantity})::int` }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(scope, inArray(orders.status, REVENUE))).groupBy(orderItems.name).orderBy(sql`sum(${orderItems.quantity}) desc`).limit(5);
  return ok({ totalOrders, activeOrders, deliveredOrders, revenue: round2(revenue), averageOrderValue: revenueOrders ? round2(revenue / revenueOrders) : 0, byStatus, topItems: top });
}
