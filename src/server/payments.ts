import { db } from "@/db";
import { payments } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import crypto from "node:crypto";
import { ApiError, Validator, round2, type Session } from "./core";
import { created, idParam, me, ok, pageOf, paging, type Ctx } from "./ctx";

type P = typeof payments.$inferSelect;
export const METHODS = ["UPI", "CARD", "WALLET", "COD"] as const;
export type Method = (typeof METHODS)[number];

export const toPayment = (p: P) => ({ id: p.id, orderId: p.orderId, userId: p.userId, amount: p.amount, method: p.method, status: p.status, transactionRef: p.transactionRef, instrument: p.instrument, failureReason: p.failureReason, createdAt: p.createdAt, refundedAt: p.refundedAt });

export function luhn(digits: string) {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

function instrumentOf(method: Method, upiId?: string, cardNumber?: string) {
  if (method === "CARD") {
    const d = (cardNumber ?? "").replace(/[\s-]/g, "");
    if (!/^\d{13,19}$/.test(d) || !luhn(d)) throw ApiError.bad("Card number is invalid");
    return { label: `Card **** ${d.slice(-4)}`, digits: d };
  }
  if (method === "UPI") {
    const id = (upiId ?? "").trim();
    if (!/^[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}$/.test(id)) throw ApiError.bad("UPI id must look like name@bank");
    return { label: `${id.slice(0, 2)}***${id.slice(id.indexOf("@"))}`, digits: "" };
  }
  return { label: method === "WALLET" ? "QuickBite Wallet" : "Cash on delivery", digits: "" };
}

/** Simulated gateway. Card ending 0002 declines, 9995 insufficient funds, UPI starting with "fail" declines. */
function simulate(method: Method, amount: number, upiId: string | undefined, digits: string): string | null {
  if (method === "CARD") return digits.endsWith("0002") ? "Card declined by issuer" : digits.endsWith("9995") ? "Insufficient funds" : null;
  if (method === "UPI") return (upiId ?? "").trim().toLowerCase().startsWith("fail") ? "UPI collect request rejected" : null;
  if (method === "WALLET") return amount > 5000 ? "Insufficient wallet balance" : null;
  return null;
}

export async function chargePayment(user: Session, r: { orderId: number; amount: number; method: Method; upiId?: string; cardNumber?: string; idempotencyKey?: string }) {
  const key = r.idempotencyKey?.trim() || `order-${r.orderId}`;
  const [existing] = await db.select().from(payments).where(eq(payments.idempotencyKey, key));
  if (existing) {
    if (existing.orderId !== r.orderId || round2(existing.amount) !== round2(r.amount)) throw ApiError.conflict("Idempotency key was already used with a different order or amount");
    if (existing.status !== "FAILED") return toPayment(existing); // replay: original result, never a second charge
  }
  const inst = instrumentOf(r.method, r.upiId, r.cardNumber);
  const decline = simulate(r.method, r.amount, r.upiId, inst.digits);
  const values = {
    orderId: r.orderId, userId: user.userId, amount: round2(r.amount), method: r.method, idempotencyKey: key, instrument: inst.label, failureReason: decline,
    status: decline ? "FAILED" : r.method === "COD" ? "AUTHORIZED" : "SUCCESS",
    transactionRef: `TXN${crypto.randomBytes(7).toString("hex").toUpperCase()}`,
  };
  const [row] = existing ? await db.update(payments).set(values).where(eq(payments.id, existing.id)).returning() : await db.insert(payments).values(values).returning();
  if (row.status === "FAILED") throw new ApiError(402, "PAYMENT_DECLINED", `Payment declined: ${decline}`);
  return toPayment(row);
}

/** Idempotent compensating action used when a restaurant rejects / a customer cancels. */
export async function refundByOrder(orderId: number) {
  const list = await db.select().from(payments).where(eq(payments.orderId, orderId)).orderBy(desc(payments.createdAt));
  if (!list.length) throw ApiError.notFound(`No payment found for order ${orderId}`);
  const done = list.find((p) => p.status === "REFUNDED");
  if (done) return toPayment(done);
  const target = list.find((p) => p.status === "SUCCESS" || p.status === "AUTHORIZED");
  if (!target) throw ApiError.conflict(`Order ${orderId} has no refundable payment`);
  const [row] = await db.update(payments).set({ status: "REFUNDED", refundedAt: new Date() }).where(eq(payments.id, target.id)).returning();
  return toPayment(row);
}

// ---- HTTP handlers -----------------------------------------------------------------------------------------------

export async function charge(c: Ctx) {
  const v = new Validator(c.body);
  const input = {
    orderId: v.num("orderId", { int: true, min: 1 }),
    amount: v.num("amount", { min: 1, max: 200000 }),
    method: v.oneOf("method", METHODS),
    upiId: v.str("upiId", { optional: true, max: 60 }),
    cardNumber: v.str("cardNumber", { optional: true, max: 25 }),
    idempotencyKey: v.str("idempotencyKey", { optional: true, max: 80 }),
  };
  v.done();
  return created(await chargePayment(me(c), input), "Payment processed");
}

export async function forOrder(c: Ctx) {
  const u = me(c);
  const [p] = await db.select().from(payments).where(eq(payments.orderId, idParam(c, "orderId"))).orderBy(desc(payments.createdAt)).limit(1);
  if (!p) throw ApiError.notFound("No payment found for this order");
  if (u.role === "CUSTOMER" && p.userId !== u.userId) throw ApiError.forbidden("This payment belongs to another customer");
  return ok(toPayment(p));
}

export async function myPayments(c: Ctx) {
  const { page, size, offset } = paging(c.query, 20, 100);
  const where = eq(payments.userId, me(c).userId);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(payments).where(where);
  const rows = await db.select().from(payments).where(where).orderBy(desc(payments.createdAt)).limit(size).offset(offset);
  return ok(pageOf(rows.map(toPayment), page, size, n));
}

export async function refund(c: Ctx) {
  if (me(c).role !== "ADMIN") throw ApiError.forbidden("Refunds can only be issued by the order service or an administrator");
  return ok(await refundByOrder(idParam(c, "orderId")), "Payment refunded");
}

export async function ledger(c: Ctx) {
  const { page, size, offset } = paging(c.query, 20, 100);
  const status = c.query.get("status");
  const where = status ? eq(payments.status, status) : undefined;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(payments).where(where);
  const rows = await db.select().from(payments).where(where).orderBy(desc(payments.createdAt)).limit(size).offset(offset);
  return ok(pageOf(rows.map(toPayment), page, size, n));
}

export async function summary() {
  const rows = await db.select({ status: payments.status, n: sql<number>`count(*)::int`, sum: sql<number>`coalesce(sum(${payments.amount}),0)::float` }).from(payments).groupBy(payments.status);
  const g = (s: string[]) => rows.filter((r) => s.includes(r.status));
  return ok({
    successful: g(["SUCCESS", "AUTHORIZED"]).reduce((a, r) => a + r.n, 0),
    failed: g(["FAILED"]).reduce((a, r) => a + r.n, 0),
    refunded: g(["REFUNDED"]).reduce((a, r) => a + r.n, 0),
    collected: g(["SUCCESS", "AUTHORIZED"]).reduce((a, r) => a + r.sum, 0),
    refundedAmount: g(["REFUNDED"]).reduce((a, r) => a + r.sum, 0),
  });
}

