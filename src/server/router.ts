import { NextResponse, type NextRequest } from "next/server";
import * as auth from "./auth";
import * as catalog from "./catalog";
import { ApiError, verifyJwt, type Role, type Session } from "./core";
import type { Ctx, Result } from "./ctx";
import * as orders from "./orders";
import * as pay from "./payments";
import { ensureSeeded } from "./seed";

type Handler = (c: Ctx) => Promise<Result> | Result;
type Route = { method: string; pattern: string[]; handler: Handler; access: "public" | "auth" | Role[] };

const R = (method: string, path: string, handler: Handler, access: Route["access"] = "auth"): Route => ({ method, pattern: path.split("/").filter(Boolean), handler, access });
const OWNER: Role[] = ["RESTAURANT_OWNER", "ADMIN"];
const CUSTOMER: Role[] = ["CUSTOMER"];
const ADMIN: Role[] = ["ADMIN"];

/**
 * The standalone twin of the Spring Boot gateway + services: same paths, same JSON envelope,
 * same RBAC. Literal segments are listed before ":param" ones so /orders/my never matches /orders/:id.
 */
const routes: Route[] = [
  R("POST", "/auth/register", auth.register, "public"),
  R("POST", "/auth/login", auth.login, "public"),
  R("POST", "/auth/otp/request", auth.otpRequest, "public"),
  R("POST", "/auth/otp/verify", auth.otpVerify, "public"),
  R("POST", "/auth/password/reset", auth.passwordReset, "public"),
  R("POST", "/auth/refresh", auth.refresh, "public"),
  R("POST", "/auth/logout", auth.logout, "public"),
  R("GET", "/auth/me", auth.whoAmI),
  R("GET", "/auth/users", auth.listUsers, ADMIN),
  R("PATCH", "/auth/users/:id/status", auth.setUserStatus, ADMIN),

  R("GET", "/restaurants", catalog.search, "public"),
  R("GET", "/restaurants/cuisines", catalog.cuisines, "public"),
  R("GET", "/restaurants/cities", catalog.cities, "public"),
  R("GET", "/restaurants/manage/mine", catalog.mine, OWNER),
  R("PUT", "/restaurants/menu-items/:itemId", catalog.updateItem, OWNER),
  R("PATCH", "/restaurants/menu-items/:itemId/availability", catalog.setAvailability, OWNER),
  R("DELETE", "/restaurants/menu-items/:itemId", catalog.deleteItem, OWNER),
  R("GET", "/restaurants/:id", catalog.getRestaurant, "public"),
  R("GET", "/restaurants/:id/menu", catalog.menu, "public"),
  R("POST", "/restaurants", catalog.createRestaurant, OWNER),
  R("PUT", "/restaurants/:id", catalog.updateRestaurant, OWNER),
  R("PATCH", "/restaurants/:id/open", catalog.setOpen, OWNER),
  R("DELETE", "/restaurants/:id", catalog.deleteRestaurant, OWNER),
  R("POST", "/restaurants/:id/menu", catalog.addItem, OWNER),

  R("POST", "/orders", orders.place, CUSTOMER),
  R("GET", "/orders", orders.allOrders, ADMIN),
  R("GET", "/orders/my", orders.myOrders),
  R("GET", "/orders/promo", orders.promoOffers),
  R("POST", "/orders/promo/validate", orders.promoValidate, CUSTOMER),
  R("GET", "/orders/incoming", orders.incoming, OWNER),
  R("GET", "/orders/analytics", orders.analytics, OWNER),
  R("GET", "/orders/:id", orders.getOrder),
  R("POST", "/orders/:id/cancel", orders.cancel, ["CUSTOMER", "ADMIN"]),
  R("POST", "/orders/:id/accept", orders.accept, OWNER),
  R("POST", "/orders/:id/reject", orders.reject, OWNER),
  R("PATCH", "/orders/:id/status", orders.updateStatus, OWNER),

  R("POST", "/payments", pay.charge, ["CUSTOMER", "ADMIN"]),
  R("GET", "/payments", pay.ledger, ADMIN),
  R("GET", "/payments/my", pay.myPayments),
  R("GET", "/payments/summary", pay.summary, ADMIN),
  R("GET", "/payments/order/:orderId", pay.forOrder),
  R("POST", "/payments/order/:orderId/refund", pay.refund),
];

function match(method: string, segs: string[]) {
  for (const r of routes) {
    if (r.method !== method || r.pattern.length !== segs.length) continue;
    const params: Record<string, string> = {};
    if (r.pattern.every((p, i) => (p.startsWith(":") ? ((params[p.slice(1)] = decodeURIComponent(segs[i])), true) : p === segs[i]))) return { route: r, params };
  }
  return null;
}

const envelope = (body: object, status: number) => NextResponse.json({ ...body, timestamp: new Date().toISOString() }, { status });

export async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const segs = (await ctx.params).path;
  const path = "/api/" + segs.join("/");
  try {
    await ensureSeeded();
    const found = match(req.method, segs);
    if (!found) {
      const exists = routes.some((r) => r.pattern.length === segs.length && r.pattern.every((p, i) => p.startsWith(":") || p === segs[i]));
      throw exists ? new ApiError(405, "METHOD_NOT_ALLOWED", `Request method '${req.method}' is not supported`) : ApiError.notFound(`No endpoint ${req.method} ${path}`);
    }
    let user: Session | null = null;
    const header = req.headers.get("authorization");
    if (header?.toLowerCase().startsWith("bearer ")) {
      try {
        user = verifyJwt(header.slice(7).trim());
      } catch (e) {
        if (found.route.access !== "public") throw e;
      }
    }
    const { access } = found.route;
    if (access !== "public") {
      if (!user) throw ApiError.unauthorized("Authentication required - send 'Authorization: Bearer <token>'");
      if (Array.isArray(access) && !access.includes(user.role)) throw ApiError.forbidden("You do not have permission to perform this action");
    }
    let body: Record<string, unknown> = {};
    if (req.method !== "GET" && req.method !== "DELETE") {
      const text = await req.text();
      if (text.trim()) {
        try {
          const parsed = JSON.parse(text);
          if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
          body = parsed;
        } catch {
          throw new ApiError(400, "MALFORMED_REQUEST", "Malformed request: check the JSON body");
        }
      }
    }
    const result = await found.route.handler({ body, query: req.nextUrl.searchParams, params: found.params, user, headers: req.headers });
    return envelope({ success: true, message: result.message ?? "OK", data: result.data ?? null }, result.status ?? 200);
  } catch (e) {
    if (e instanceof ApiError) return envelope({ success: false, code: e.code, message: e.message, errors: e.errors, path }, e.status);
    console.error(`Unhandled error on ${req.method} ${path}`, e);
    return envelope({ success: false, code: "INTERNAL_ERROR", message: "Something went wrong on our side. Please try again.", errors: [], path }, 500);
  }
}
