"use client";

import { useAuth, useCart, useToast } from "@/components/providers";
import { Empty, Field, Spinner, VegMark } from "@/components/ui";
import { ApiFail, api, money, type Order, type Restaurant } from "@/lib/api";
import { Banknote, CreditCard, Smartphone, Tag, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Method = "UPI" | "CARD" | "WALLET" | "COD";
const METHODS: { id: Method; label: string; hint: string; icon: typeof Wallet }[] = [
  { id: "UPI", label: "UPI", hint: "Pay with any UPI app", icon: Smartphone },
  { id: "CARD", label: "Card", hint: "Credit or debit card", icon: CreditCard },
  { id: "WALLET", label: "Wallet", hint: "QuickBite wallet", icon: Wallet },
  { id: "COD", label: "Cash", hint: "Pay when it arrives", icon: Banknote },
];

export default function Checkout() {
  const { user, ready } = useAuth();
  const { cart, subtotal, setQty, clear } = useCart();
  const toast = useToast();
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [method, setMethod] = useState<Method>("UPI");
  const [upi, setUpi] = useState("priya@oksbi");
  const [card, setCard] = useState("4242 4242 4242 4242");
  const [promo, setPromo] = useState("");
  const [applied, setApplied] = useState<{ code: string; discount: number } | null>(null);
  const [promoErr, setPromoErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef(typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()));

  useEffect(() => { setAddress(localStorage.getItem("qb.address") ?? ""); }, []);
  useEffect(() => {
    if (cart.restaurantId) api<Restaurant>(`/restaurants/${cart.restaurantId}`, { auth: false }).then(setRestaurant).catch(() => {});
  }, [cart.restaurantId]);
  useEffect(() => { if (ready && !user) router.replace("/login?next=/checkout"); }, [ready, user, router]);

  const fee = restaurant?.deliveryFee ?? 0;
  const discount = applied && subtotal >= 1 ? Math.min(applied.discount, subtotal) : 0;
  const total = Math.max(0, subtotal + fee - discount);

  const applyPromo = async () => {
    setPromoErr("");
    try {
      const r = await api<{ code: string; discount: number }>("/orders/promo/validate", { method: "POST", body: { code: promo, subtotal } });
      setApplied(r);
      toast(`${r.code} applied: you save ${money(r.discount)}`);
    } catch (e) {
      setApplied(null);
      setPromoErr(e instanceof ApiFail ? e.message : "Could not apply code");
    }
  };

  const place = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      localStorage.setItem("qb.address", address);
      const order = await api<Order>("/orders", {
        method: "POST",
        body: {
          restaurantId: cart.restaurantId, deliveryAddress: address, notes: notes || undefined, paymentMethod: method,
          upiId: method === "UPI" ? upi : undefined, cardNumber: method === "CARD" ? card : undefined, promoCode: applied?.code,
          items: cart.lines.map((l) => ({ menuItemId: l.id, quantity: l.qty })), idempotencyKey: key.current,
        },
      });
      clear();
      toast(`Order ${order.orderNumber} placed`);
      router.push(`/orders/${order.id}?placed=1`);
    } catch (err) {
      if (err instanceof ApiFail) {
        setError(err.full);
        if (err.code === "PAYMENT_DECLINED") key.current = crypto.randomUUID(); // a retry is a fresh attempt
      } else setError("Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  if (ready && user && user.role !== "CUSTOMER") return <div className="px-4 py-20"><Empty title="Customers only" hint="Switch to a customer account to place orders." action={<Link href="/dashboard" className="btn btn-ink">Back to dashboard</Link>} /></div>;
  if (!cart.lines.length) return <div className="px-4 py-20"><Empty title="Your cart is empty" hint="Pick something delicious first." action={<Link href="/restaurants" className="btn btn-primary">Browse restaurants</Link>} /></div>;

  return (
    <form onSubmit={place} className="mx-auto grid max-w-5xl gap-8 px-4 py-10 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <h1 className="font-display text-4xl font-semibold">Checkout</h1>

        <section className="card p-5">
          <h2 className="font-bold">1. Delivery address</h2>
          <textarea className="input mt-3 min-h-20" required minLength={5} maxLength={300} placeholder="House / flat, street, landmark, city" value={address} onChange={(e) => setAddress(e.target.value)} />
          <input className="input mt-3" maxLength={300} placeholder="Note for the kitchen (optional), e.g. less spicy" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </section>

        <section className="card p-5">
          <h2 className="font-bold">2. Payment</h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {METHODS.map((m) => (
              <button type="button" key={m.id} onClick={() => setMethod(m.id)} className={`rounded-xl border-[1.5px] p-3 text-left transition ${method === m.id ? "border-ink bg-saffron-soft" : "border-line hover:border-ink/50"}`} aria-pressed={method === m.id}>
                <m.icon className={`h-5 w-5 ${method === m.id ? "text-tomato" : "text-muted"}`} />
                <p className="mt-1.5 text-sm font-bold">{m.label}</p>
                <p className="text-[11px] leading-tight text-muted">{m.hint}</p>
              </button>
            ))}
          </div>
          <div className="mt-4">
            {method === "UPI" && <Field label="UPI ID" hint="Demo: any name@bank works. A handle starting with 'fail' is declined."><input className="input" required value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@bank" /></Field>}
            {method === "CARD" && <Field label="Card number" hint="Demo: 4242 4242 4242 4242 succeeds. 4000 0000 0000 0002 is declined."><input className="input font-mono" required inputMode="numeric" value={card} onChange={(e) => setCard(e.target.value)} /></Field>}
            {method === "WALLET" && <p className="rounded-lg bg-paper p-3 text-sm text-muted">Wallet payments are approved up to {money(5000)}.</p>}
            {method === "COD" && <p className="rounded-lg bg-paper p-3 text-sm text-muted">Keep {money(total)} ready. The rider collects it at your door.</p>}
          </div>
        </section>

        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-bold"><Tag className="h-4 w-4 text-tomato" />Promo code</h2>
          <div className="mt-3 flex gap-2">
            <input className="input uppercase" placeholder="WELCOME20" value={promo} onChange={(e) => { setPromo(e.target.value); setPromoErr(""); }} />
            <button type="button" className="btn btn-ghost" onClick={applyPromo} disabled={!promo.trim()}>Apply</button>
          </div>
          {promoErr && <p className="mt-2 text-sm font-medium text-tomato-dark">{promoErr}</p>}
          {applied && <p className="mt-2 text-sm font-semibold text-leaf">{applied.code} applied. You save {money(applied.discount)}.</p>}
          {!applied && <p className="mt-2 text-xs text-muted">Try WELCOME20 (20% off above {money(199)}), LUNCH10 or FEAST15.</p>}
        </section>
      </div>

      <aside>
        <div className="card sticky top-24 p-5">
          <h2 className="font-display text-xl font-semibold">Order summary</h2>
          <p className="text-sm text-muted">{cart.restaurantName}</p>
          <ul className="mt-4 space-y-3">
            {cart.lines.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2"><VegMark veg={l.veg} /><span className="truncate">{l.name}</span></span>
                <span className="flex shrink-0 items-center gap-2">
                  <select className="rounded-md border border-line bg-paper px-1 py-0.5 text-xs font-bold" value={l.qty} onChange={(e) => { setQty(l.id, Number(e.target.value)); setApplied(null); }} aria-label={`Quantity of ${l.name}`}>
                    {[...Array(21).keys()].map((n) => <option key={n} value={n}>{n === 0 ? "Remove" : n}</option>)}
                  </select>
                  <span className="w-16 text-right font-semibold">{money(l.price * l.qty)}</span>
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Items</dt><dd>{money(subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{money(fee)}</dd></div>
            {discount > 0 && <div className="flex justify-between font-semibold text-leaf"><dt>Promo {applied?.code}</dt><dd>-{money(discount)}</dd></div>}
            <div className="flex justify-between border-t border-line pt-3 text-lg font-bold"><dt>To pay</dt><dd>{money(total)}</dd></div>
          </dl>
          {error && <p role="alert" className="mt-4 rounded-lg bg-tomato-soft px-3 py-2 text-sm font-medium text-tomato-dark">{error}</p>}
          <button className="btn btn-primary mt-5 w-full !py-3.5 text-base" disabled={busy || !restaurant}>{busy && <Spinner />}{method === "COD" ? "Place order" : `Pay ${money(total)}`}</button>
          <p className="mt-3 text-center text-xs text-muted">Final prices are confirmed by the restaurant service at checkout.</p>
        </div>
      </aside>
    </form>
  );
}
