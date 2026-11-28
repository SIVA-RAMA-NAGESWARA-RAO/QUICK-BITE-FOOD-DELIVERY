/**
 * API client. Talks to the built-in API at /api by default, or to the Spring Boot gateway when
 * NEXT_PUBLIC_API_BASE=http://localhost:8080 is set - the contract is identical.
 * Handles the { success, data, message } envelope, bearer tokens and one transparent refresh on expiry.
 */
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "").replace(/\/$/, "");

export type Role = "CUSTOMER" | "RESTAURANT_OWNER" | "ADMIN";
export type User = { id: number; name: string; email: string; phone?: string | null; role: Role; enabled: boolean; createdAt: string; lastLoginAt?: string | null };
export type AuthResult = { accessToken: string; refreshToken: string; user: User; expiresInSeconds: number };
export type Page<T> = { items: T[]; page: number; size: number; totalItems: number; totalPages: number };
export type Restaurant = { id: number; name: string; description?: string; cuisine: string; city: string; address: string; imageUrl?: string; ownerId: number; open: boolean; rating: number; deliveryFee: number; avgDeliveryMinutes: number };
export type MenuItem = { id: number; restaurantId: number; name: string; description?: string; price: number; category: string; veg: boolean; available: boolean; imageUrl?: string };
export type OrderStatus = "PENDING_PAYMENT" | "PAYMENT_FAILED" | "PLACED" | "ACCEPTED" | "REJECTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
export type Order = {
  id: number; orderNumber: string; status: OrderStatus; customerId: number; customerName: string; restaurantId: number; restaurantName: string;
  items: { menuItemId: number; name: string; unitPrice: number; quantity: number; lineTotal: number }[];
  subtotal: number; deliveryFee: number; discount: number; total: number; promoCode?: string; deliveryAddress: string; notes?: string;
  paymentMethod: string; paymentStatus: string; paymentRef?: string; estimatedDeliveryAt?: string; createdAt: string; updatedAt: string;
  timeline: { status: OrderStatus; actor?: string; note?: string; at: string }[]; nextStatuses: OrderStatus[];
};
export type Analytics = { totalOrders: number; activeOrders: number; deliveredOrders: number; revenue: number; averageOrderValue: number; byStatus: Record<string, number>; topItems: { name: string; quantity: number }[] };
export type Payment = { id: number; orderId: number; userId: number; amount: number; method: string; status: string; transactionRef: string; instrument?: string; failureReason?: string; createdAt: string };

export class ApiFail extends Error {
  constructor(public status: number, public code: string, message: string, public errors: string[] = []) {
    super(message);
  }
  /** Message plus field level details, ready for a toast. */
  get full() {
    return this.errors.length ? `${this.message}: ${this.errors.join("; ")}` : this.message;
  }
}

const KEY = "qb.session";
type Stored = { accessToken: string; refreshToken: string; user: User };

export const session = {
  get(): Stored | null {
    if (typeof window === "undefined") return null;
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? "null");
    } catch {
      return null;
    }
  },
  set(s: Stored | null) {
    if (typeof window === "undefined") return;
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event("qb:session"));
  },
};

let refreshing: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  const s = session.get();
  if (!s) return false;
  refreshing ??= fetch(`${API_BASE}/api/auth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken: s.refreshToken }) })
    .then(async (r) => {
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) return false;
      session.set({ accessToken: j.data.accessToken, refreshToken: j.data.refreshToken, user: j.data.user });
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

type Opts = { method?: string; body?: unknown; auth?: boolean };

export async function api<T = unknown>(path: string, opts: Opts = {}, retried = false): Promise<T> {
  const s = session.get();
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (s && opts.auth !== false) headers.Authorization = `Bearer ${s.accessToken}`;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method: opts.method ?? "GET", headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, cache: "no-store" });
  } catch {
    throw new ApiFail(0, "NETWORK", "Cannot reach the server. Check that the backend is running.");
  }
  const json = await res.json().catch(() => null);
  if (res.ok && json?.success) return json.data as T;
  const code = json?.code ?? "ERROR";
  if (res.status === 401 && !retried && s && opts.auth !== false && (code === "TOKEN_EXPIRED" || code === "UNAUTHORIZED" || code === "TOKEN_INVALID")) {
    if (await tryRefresh()) return api<T>(path, opts, true);
    session.set(null);
  }
  throw new ApiFail(res.status, code, json?.message ?? `Request failed (${res.status})`, json?.errors ?? []);
}

// ---- formatting helpers --------------------------------------------------------------------------------------------

export const money = (n: number | undefined | null) => "\u20B9" + (n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Awaiting payment", PAYMENT_FAILED: "Payment failed", PLACED: "Waiting for restaurant", ACCEPTED: "Accepted", REJECTED: "Rejected",
  PREPARING: "Being prepared", OUT_FOR_DELIVERY: "On the way", DELIVERED: "Delivered", CANCELLED: "Cancelled",
};

export function timeAgo(iso: string) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");
