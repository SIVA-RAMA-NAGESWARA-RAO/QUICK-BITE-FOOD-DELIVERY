"use client";

import { api, session, type AuthResult, type MenuItem, type Role, type User } from "@/lib/api";
import { CheckCircle2, Info, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

// ---- toasts ---------------------------------------------------------------------------------------------------------
type Toast = { id: number; kind: "ok" | "err" | "info"; text: string };
const ToastCtx = createContext<(text: string, kind?: Toast["kind"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

// ---- auth -----------------------------------------------------------------------------------------------------------
type AuthCtxType = {
  user: User | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<User>;
  signInOtp: (email: string, otp: string) => Promise<User>;
  signUp: (b: { name: string; email: string; phone?: string; password: string; role: Role }) => Promise<User>;
  signOut: () => Promise<void>;
};
const AuthCtx = createContext<AuthCtxType>(null as never);
export const useAuth = () => useContext(AuthCtx);

// ---- cart -----------------------------------------------------------------------------------------------------------
export type CartLine = { id: number; name: string; price: number; qty: number; veg: boolean };
type Cart = { restaurantId: number | null; restaurantName: string; lines: CartLine[] };
type CartCtxType = {
  cart: Cart;
  count: number;
  subtotal: number;
  add: (restaurant: { id: number; name: string }, item: MenuItem) => void;
  setQty: (itemId: number, qty: number) => void;
  clear: () => void;
};
const CartCtx = createContext<CartCtxType>(null as never);
export const useCart = () => useContext(CartCtx);
const EMPTY: Cart = { restaurantId: null, restaurantName: "", lines: [] };

const subscribe = (cb: () => void) => {
  window.addEventListener("qb:session", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("qb:session", cb);
    window.removeEventListener("storage", cb);
  };
};

export function Providers({ children }: { children: ReactNode }) {
  // toasts
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toast = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  // auth: session lives in localStorage, read through useSyncExternalStore (no hydration mismatch)
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem("qb.session") ?? "", () => "");
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const user = useMemo<User | null>(() => {
    try {
      return raw ? (JSON.parse(raw) as { user: User }).user : null;
    } catch {
      return null;
    }
  }, [raw]);

  const store = (r: AuthResult) => {
    session.set({ accessToken: r.accessToken, refreshToken: r.refreshToken, user: r.user });
    return r.user;
  };
  const auth: AuthCtxType = {
    user,
    ready,
    signIn: async (email, password) => store(await api<AuthResult>("/auth/login", { method: "POST", body: { email, password }, auth: false })),
    signInOtp: async (email, otp) => store(await api<AuthResult>("/auth/otp/verify", { method: "POST", body: { email, otp }, auth: false })),
    signUp: async (b) => store(await api<AuthResult>("/auth/register", { method: "POST", body: b, auth: false })),
    signOut: async () => {
      const s = session.get();
      session.set(null);
      localStorage.removeItem("qb.cart");
      window.dispatchEvent(new Event("qb:cart"));
      if (s) await api("/auth/logout", { method: "POST", body: { refreshToken: s.refreshToken }, auth: false }).catch(() => {});
    },
  };

  // cart
  const cartRaw = useSyncExternalStore(
    (cb) => {
      window.addEventListener("qb:cart", cb);
      return () => window.removeEventListener("qb:cart", cb);
    },
    () => localStorage.getItem("qb.cart") ?? "",
    () => "",
  );
  const cart = useMemo<Cart>(() => {
    try {
      return cartRaw ? (JSON.parse(cartRaw) as Cart) : EMPTY;
    } catch {
      return EMPTY;
    }
  }, [cartRaw]);
  const write = (c: Cart) => {
    if (c.lines.length) localStorage.setItem("qb.cart", JSON.stringify(c));
    else localStorage.removeItem("qb.cart");
    window.dispatchEvent(new Event("qb:cart"));
  };
  const cartApi: CartCtxType = {
    cart,
    count: cart.lines.reduce((a, l) => a + l.qty, 0),
    subtotal: cart.lines.reduce((a, l) => a + l.qty * l.price, 0),
    add: (restaurant, item) => {
      let base = cart;
      if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
        if (!window.confirm(`Your cart has items from ${cart.restaurantName}. Start a new cart with ${restaurant.name}?`)) return;
        base = EMPTY;
      }
      const existing = base.lines.find((l) => l.id === item.id);
      const lines = existing ? base.lines.map((l) => (l.id === item.id ? { ...l, qty: Math.min(20, l.qty + 1) } : l)) : [...base.lines, { id: item.id, name: item.name, price: item.price, qty: 1, veg: item.veg }];
      write({ restaurantId: restaurant.id, restaurantName: restaurant.name, lines });
    },
    setQty: (itemId, qty) => write({ ...cart, lines: cart.lines.map((l) => (l.id === itemId ? { ...l, qty } : l)).filter((l) => l.qty > 0) }),
    clear: () => write(EMPTY),
  };

  return (
    <ToastCtx.Provider value={toast}>
      <AuthCtx.Provider value={auth}>
        <CartCtx.Provider value={cartApi}>
          {children}
          <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className="rise pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl bg-ink px-4 py-3 text-sm text-paper shadow-xl">
                {t.kind === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : t.kind === "err" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-saffron" />}
                <span>{t.text}</span>
              </div>
            ))}
          </div>
        </CartCtx.Provider>
      </AuthCtx.Provider>
    </ToastCtx.Provider>
  );
}
