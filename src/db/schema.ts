import {
  boolean,
  doublePrecision,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

const money = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" });

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 160 }).notNull().unique(),
  phone: varchar("phone", { length: 20 }),
  passwordHash: text("password_hash").notNull(),
  role: varchar("role", { length: 24 }).notNull(),
  enabled: boolean("enabled").notNull().default(true),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until"),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const otpTokens = pgTable("otp_tokens", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 160 }).notNull(),
  codeHash: text("code_hash").notNull(),
  purpose: varchar("purpose", { length: 10 }).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  consumed: boolean("consumed").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const refreshTokens = pgTable("refresh_tokens", {
  id: serial("id").primaryKey(),
  token: varchar("token", { length: 80 }).notNull().unique(),
  userId: integer("user_id").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  revoked: boolean("revoked").notNull().default(false),
});

export const restaurants = pgTable(
  "restaurants",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    description: varchar("description", { length: 600 }),
    cuisine: varchar("cuisine", { length: 60 }).notNull(),
    city: varchar("city", { length: 60 }).notNull(),
    address: varchar("address", { length: 240 }).notNull(),
    imageUrl: varchar("image_url", { length: 500 }),
    ownerId: integer("owner_id").notNull(),
    open: boolean("is_open").notNull().default(true),
    rating: doublePrecision("rating").notNull().default(4),
    deliveryFee: money("delivery_fee").notNull().default(0),
    avgDeliveryMinutes: integer("avg_delivery_minutes").notNull().default(30),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_restaurants_owner").on(t.ownerId)],
);

export const menuItems = pgTable(
  "menu_items",
  {
    id: serial("id").primaryKey(),
    restaurantId: integer("restaurant_id").notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: varchar("description", { length: 400 }),
    price: money("price").notNull(),
    category: varchar("category", { length: 60 }).notNull(),
    veg: boolean("veg").notNull().default(true),
    available: boolean("available").notNull().default(true),
    imageUrl: varchar("image_url", { length: 500 }),
  },
  (t) => [index("idx_menu_restaurant").on(t.restaurantId)],
);

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    orderNumber: varchar("order_number", { length: 20 }),
    customerId: integer("customer_id").notNull(),
    customerName: varchar("customer_name", { length: 120 }).notNull(),
    restaurantId: integer("restaurant_id").notNull(),
    restaurantName: varchar("restaurant_name", { length: 120 }).notNull(),
    ownerId: integer("owner_id").notNull(),
    status: varchar("status", { length: 20 }).notNull(),
    subtotal: money("subtotal").notNull(),
    deliveryFee: money("delivery_fee").notNull(),
    discount: money("discount").notNull().default(0),
    total: money("total").notNull(),
    promoCode: varchar("promo_code", { length: 30 }),
    deliveryAddress: varchar("delivery_address", { length: 300 }).notNull(),
    notes: varchar("notes", { length: 300 }),
    paymentMethod: varchar("payment_method", { length: 10 }),
    paymentStatus: varchar("payment_status", { length: 12 }),
    paymentRef: varchar("payment_ref", { length: 40 }),
    idempotencyKey: varchar("idempotency_key", { length: 80 }).unique(),
    estimatedDeliveryAt: timestamp("estimated_delivery_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("idx_orders_customer").on(t.customerId), index("idx_orders_owner").on(t.ownerId)],
);

export const orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull(),
  menuItemId: integer("menu_item_id").notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  unitPrice: money("unit_price").notNull(),
  quantity: integer("quantity").notNull(),
  lineTotal: money("line_total").notNull(),
});

export const orderEvents = pgTable("order_events", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull(),
  status: varchar("status", { length: 20 }).notNull(),
  actor: varchar("actor", { length: 120 }),
  note: varchar("note", { length: 300 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull(),
  userId: integer("user_id").notNull(),
  amount: money("amount").notNull(),
  method: varchar("method", { length: 10 }).notNull(),
  status: varchar("status", { length: 12 }).notNull(),
  transactionRef: varchar("transaction_ref", { length: 40 }).notNull().unique(),
  idempotencyKey: varchar("idempotency_key", { length: 80 }).notNull().unique(),
  instrument: varchar("instrument", { length: 40 }),
  failureReason: varchar("failure_reason", { length: 240 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  refundedAt: timestamp("refunded_at"),
});

export const promoCodes = pgTable("promo_codes", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 30 }).notNull().unique(),
  description: varchar("description", { length: 120 }),
  percentOff: integer("percent_off").notNull(),
  maxDiscount: money("max_discount").notNull(),
  minOrder: money("min_order").notNull(),
  active: boolean("active").notNull().default(true),
});
