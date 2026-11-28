import { db } from "@/db";
import { menuItems, promoCodes, restaurants, users } from "@/db/schema";
import { sql } from "drizzle-orm";
import { hashPassword } from "./core";

const img = (id: number) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200`;

type Item = [name: string, description: string, price: number, category: string, veg: boolean];
const catalog: { owner: number; name: string; cuisine: string; city: string; address: string; description: string; rating: number; fee: number; minutes: number; image: number; items: Item[] }[] = [
  { owner: 2, name: "Smokehouse Burger Co.", cuisine: "American", city: "Bengaluru", address: "12, Church Street, MG Road", description: "Dry-aged beef, brioche buns baked every morning and fries cut in-house.", rating: 4.5, fee: 29, minutes: 25, image: 5488052, items: [
    ["Classic Smoke Burger", "Beef patty, cheddar, caramelised onion, house sauce", 249, "Burgers", false],
    ["Crispy Chicken Burger", "Buttermilk fried thigh, slaw, pickles", 229, "Burgers", false],
    ["Paneer Tikka Burger", "Tandoori paneer steak, mint mayo", 199, "Burgers", true],
    ["Loaded Fries", "Cheese sauce, jalapeno, spring onion", 149, "Sides", true],
    ["Onion Rings", "Beer-batter, chipotle dip", 119, "Sides", true],
    ["Salted Caramel Shake", "Thick shake, whipped cream", 169, "Drinks", true]] },
  { owner: 4, name: "Dum Pukht Biryani House", cuisine: "Biryani", city: "Chennai", address: "45, Anna Salai, T. Nagar", description: "Slow cooked dum biryani sealed with dough, the way it was done in Awadh.", rating: 4.7, fee: 35, minutes: 35, image: 34484975, items: [
    ["Chicken Dum Biryani", "Long grain basmati, saffron, tender chicken", 289, "Biryani", false],
    ["Mutton Biryani", "Slow cooked mutton on the bone", 369, "Biryani", false],
    ["Veg Dum Biryani", "Seasonal vegetables, paneer, fried onions", 219, "Biryani", true],
    ["Chicken 65", "Spicy, curry leaf, crisp", 199, "Starters", false],
    ["Mirchi ka Salan", "Peanut-sesame gravy", 89, "Sides", true],
    ["Double ka Meetha", "Hyderabadi bread pudding", 99, "Desserts", true]] },
  { owner: 2, name: "Fire & Dough", cuisine: "Italian", city: "Bengaluru", address: "7, 12th Main, Indiranagar", description: "Neapolitan pizza in a 450 degree wood oven. 48-hour fermented dough.", rating: 4.4, fee: 39, minutes: 30, image: 6223172, items: [
    ["Margherita", "San Marzano tomato, fior di latte, basil", 329, "Pizza", true],
    ["Diavola", "Spicy salami, chilli oil, mozzarella", 429, "Pizza", false],
    ["Quattro Formaggi", "Mozzarella, gorgonzola, parmesan, fontina", 449, "Pizza", true],
    ["Penne Arrabbiata", "Garlic, chilli, tomato", 279, "Pasta", true],
    ["Garlic Knots", "Six knots with herb butter", 139, "Sides", true],
    ["Tiramisu", "Mascarpone, espresso, cocoa", 189, "Desserts", true]] },
  { owner: 4, name: "Sakura Sushi Bar", cuisine: "Japanese", city: "Bengaluru", address: "88, Koramangala 5th Block", description: "Hand rolled sushi, ramen and small plates by a chef trained in Osaka.", rating: 4.6, fee: 49, minutes: 40, image: 11064614, items: [
    ["Salmon Nigiri (6 pc)", "Norwegian salmon, seasoned rice", 499, "Sushi", false],
    ["Dragon Roll (8 pc)", "Tempura prawn, avocado, unagi sauce", 559, "Sushi", false],
    ["Avocado Maki (8 pc)", "Avocado, cucumber, sesame", 379, "Sushi", true],
    ["Tonkotsu Ramen", "18 hour pork broth, chashu, ajitama", 449, "Ramen", false],
    ["Edamame", "Sea salt", 159, "Small plates", true],
    ["Matcha Mochi", "Three pieces", 189, "Desserts", true]] },
  { owner: 2, name: "Udupi Tiffin Corner", cuisine: "South Indian", city: "Chennai", address: "3, Mylapore Tank Street", description: "Crisp dosas, fluffy idlis and filter coffee, served the Udupi way since 1978.", rating: 4.3, fee: 19, minutes: 20, image: 20422138, items: [
    ["Masala Dosa", "Potato masala, coconut chutney, sambar", 99, "Dosa", true],
    ["Ghee Podi Dosa", "Gunpowder, melted ghee", 119, "Dosa", true],
    ["Idli (3 pc)", "Soft steamed idli with sambar", 69, "Tiffin", true],
    ["Medu Vada (2 pc)", "Crisp outside, fluffy inside", 79, "Tiffin", true],
    ["Pongal", "Ghee, pepper, cashew", 89, "Tiffin", true],
    ["Filter Coffee", "Decoction coffee in a davara", 39, "Drinks", true]] },
  { owner: 4, name: "Sugar Lane Cafe", cuisine: "Desserts", city: "Bengaluru", address: "21, Lavelle Road", description: "Cakes, crepes and coffee. Everything is baked in-house before 7 AM.", rating: 4.5, fee: 29, minutes: 25, image: 29517897, items: [
    ["Strawberry Crepe Cake", "Twenty thin crepes, vanilla cream", 249, "Cakes", true],
    ["New York Cheesecake", "Baked, berry compote", 229, "Cakes", true],
    ["Belgian Chocolate Brownie", "Warm, with vanilla ice cream", 179, "Brownies", true],
    ["Cold Brew", "12 hour steep, over ice", 149, "Coffee", true],
    ["Cappuccino", "Double shot", 139, "Coffee", true]] },
];

let seeding: Promise<void> | null = null;

/** Idempotent first-run seed (same demo data and ids as the Spring Boot services). */
export function ensureSeeded() {
  seeding ??= run().catch((e) => {
    seeding = null;
    throw e;
  });
  return seeding;
}

async function run() {
  const [{ c }] = await db.select({ c: sql<number>`count(*)::int` }).from(users);
  if (c > 0) return;
  const hash = (p: string) => hashPassword(p);
  await db.insert(users).values([
    { name: "QuickBite Admin", email: "admin@quickbite.com", phone: "9000000001", passwordHash: hash("Admin@123"), role: "ADMIN" },
    { name: "Ravi Kumar (Owner)", email: "owner@quickbite.com", phone: "9000000002", passwordHash: hash("Owner@123"), role: "RESTAURANT_OWNER" },
    { name: "Priya Sharma", email: "customer@quickbite.com", phone: "9000000003", passwordHash: hash("Customer@123"), role: "CUSTOMER" },
    { name: "Meera Nair (Owner)", email: "owner2@quickbite.com", phone: "9000000004", passwordHash: hash("Owner@123"), role: "RESTAURANT_OWNER" },
  ]);
  for (const r of catalog) {
    const [row] = await db
      .insert(restaurants)
      .values({ ownerId: r.owner, name: r.name, cuisine: r.cuisine, city: r.city, address: r.address, description: r.description, rating: r.rating, deliveryFee: r.fee, avgDeliveryMinutes: r.minutes, imageUrl: img(r.image) })
      .returning({ id: restaurants.id });
    await db.insert(menuItems).values(r.items.map(([name, description, price, category, veg]) => ({ restaurantId: row.id, name, description, price, category, veg })));
  }
  await db.insert(promoCodes).values([
    { code: "WELCOME20", description: "20% off your order (up to 100) on orders above 199", percentOff: 20, maxDiscount: 100, minOrder: 199 },
    { code: "FEAST15", description: "15% off (up to 150) on orders above 499", percentOff: 15, maxDiscount: 150, minOrder: 499 },
    { code: "LUNCH10", description: "10% off (up to 60) on any order above 99", percentOff: 10, maxDiscount: 60, minOrder: 99 },
  ]);
}
