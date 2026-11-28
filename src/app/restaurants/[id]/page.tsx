"use client";

import { useAuth, useCart, useToast } from "@/components/providers";
import { Empty, VegMark } from "@/components/ui";
import { api, money, type MenuItem, type Restaurant } from "@/lib/api";
import { Clock, MapPin, Minus, Plus, ShoppingBag, Star } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

export default function RestaurantPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { cart, add, setQty, subtotal, count } = useCart();
  const toast = useToast();
  const [r, setR] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<MenuItem[] | null>(null);
  const [err, setErr] = useState("");
  const [vegOnly, setVegOnly] = useState(false);

  useEffect(() => {
    api<Restaurant>(`/restaurants/${id}`, { auth: false }).then(setR).catch((e) => setErr(e.message));
    api<MenuItem[]>(`/restaurants/${id}/menu`, { auth: false }).then(setMenu).catch(() => setMenu([]));
  }, [id]);

  const groups = useMemo(() => {
    const m = new Map<string, MenuItem[]>();
    (menu ?? []).filter((i) => !vegOnly || i.veg).forEach((i) => m.set(i.category, [...(m.get(i.category) ?? []), i]));
    return [...m.entries()];
  }, [menu, vegOnly]);

  if (err) return <div className="px-4 py-20"><Empty title="Restaurant not found" hint={err} action={<Link href="/restaurants" className="btn btn-ink">Browse restaurants</Link>} /></div>;
  if (!r) return <div className="mx-auto max-w-6xl px-4 py-10"><div className="skeleton h-64" /><div className="skeleton mt-6 h-96" /></div>;

  const inCart = cart.restaurantId === r.id;
  const qtyOf = (itemId: number) => (inCart ? cart.lines.find((l) => l.id === itemId)?.qty ?? 0 : 0);
  const canOrder = !user || user.role === "CUSTOMER";

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-6">
      <div className="relative overflow-hidden rounded-3xl border-[1.5px] border-ink">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r.imageUrl ?? ""} alt={r.name} className={`h-60 w-full object-cover md:h-72 ${r.open ? "" : "grayscale"}`} />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/20 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 flex flex-wrap items-end justify-between gap-4 p-6 text-paper">
          <div>
            <p className="text-sm font-medium text-paper/80">{r.cuisine}</p>
            <h1 className="font-display text-3xl font-semibold md:text-5xl">{r.name}</h1>
            <p className="mt-1.5 flex items-center gap-1.5 text-sm text-paper/80"><MapPin className="h-4 w-4" />{r.address}, {r.city}</p>
          </div>
          <div className="flex gap-2 text-sm font-bold">
            <span className="flex items-center gap-1 rounded-lg bg-leaf px-3 py-1.5">{r.rating.toFixed(1)} <Star className="h-3.5 w-3.5 fill-current" /></span>
            <span className="flex items-center gap-1 rounded-lg bg-paper px-3 py-1.5 text-ink"><Clock className="h-3.5 w-3.5" />{r.avgDeliveryMinutes} min</span>
            <span className="rounded-lg bg-paper px-3 py-1.5 text-ink">{money(r.deliveryFee)} delivery</span>
          </div>
        </div>
      </div>
      {r.description && <p className="mt-5 max-w-2xl text-muted">{r.description}</p>}
      {!r.open && <div className="mt-5 rounded-xl border-[1.5px] border-tomato bg-tomato-soft px-4 py-3 text-sm font-semibold text-tomato-dark">This kitchen is closed right now. You can look at the menu, but ordering is paused.</div>}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_340px]">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold">Menu</h2>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} className="h-4 w-4 accent-[#1f7a4d]" /> Veg only
            </label>
          </div>
          {menu === null ? <div className="skeleton h-72" /> : groups.length === 0 ? <Empty title="Nothing on the menu" hint={vegOnly ? "No vegetarian dishes here." : "This kitchen has not added dishes yet."} /> : groups.map(([cat, items]) => (
            <section key={cat} className="mt-6">
              <h3 className="mb-1 text-sm font-bold uppercase tracking-wider text-muted">{cat} <span className="font-medium">({items.length})</span></h3>
              <ul className="divide-y divide-line">
                {items.map((i) => {
                  const q = qtyOf(i.id);
                  return (
                    <li key={i.id} className={`flex items-start justify-between gap-4 py-5 ${i.available ? "" : "opacity-55"}`}>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2"><VegMark veg={i.veg} /><h4 className="font-bold">{i.name}</h4></div>
                        <p className="mt-1 font-semibold">{money(i.price)}</p>
                        {i.description && <p className="mt-1 max-w-md text-sm text-muted">{i.description}</p>}
                      </div>
                      <div className="w-28 shrink-0 text-right">
                        {!i.available ? <span className="inline-block rounded-md bg-stone-200 px-2.5 py-1.5 text-xs font-bold text-stone-600">SOLD OUT</span>
                          : !canOrder || !r.open ? null
                          : q === 0 ? <button className="btn btn-ghost w-full !border-leaf !py-2 !text-leaf hover:!bg-leaf-soft" onClick={() => { add(r, i); }}>ADD</button>
                          : (
                            <div className="flex items-center justify-between rounded-xl bg-leaf px-1.5 py-1.5 text-white">
                              <button onClick={() => setQty(i.id, q - 1)} className="grid h-7 w-7 place-items-center rounded-lg hover:bg-white/20" aria-label="Remove one"><Minus className="h-4 w-4" /></button>
                              <span className="text-sm font-bold">{q}</span>
                              <button onClick={() => (q >= 20 ? toast("Maximum 20 of one item", "info") : setQty(i.id, q + 1))} className="grid h-7 w-7 place-items-center rounded-lg hover:bg-white/20" aria-label="Add one"><Plus className="h-4 w-4" /></button>
                            </div>
                          )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        <aside className="hidden lg:block">
          <div className="card sticky top-24 p-5">
            <h3 className="font-display text-xl font-semibold">Your cart</h3>
            {!inCart || cart.lines.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing here yet. Add a dish to get started.</p> : (
              <>
                <p className="mt-1 text-xs text-muted">from {cart.restaurantName}</p>
                <ul className="mt-4 space-y-3">
                  {cart.lines.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2"><VegMark veg={l.veg} /><span className="truncate">{l.name}</span></span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="flex items-center rounded-lg border border-line">
                          <button className="px-1.5 py-1" onClick={() => setQty(l.id, l.qty - 1)} aria-label="Decrease"><Minus className="h-3 w-3" /></button>
                          <span className="w-5 text-center text-xs font-bold">{l.qty}</span>
                          <button className="px-1.5 py-1" onClick={() => l.qty < 20 && setQty(l.id, l.qty + 1)} aria-label="Increase"><Plus className="h-3 w-3" /></button>
                        </span>
                        <span className="w-14 text-right font-semibold">{money(l.price * l.qty)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex justify-between border-t border-line pt-4 font-bold"><span>Subtotal</span><span>{money(subtotal)}</span></div>
                <Link href="/checkout" className="btn btn-primary mt-4 w-full">Go to checkout</Link>
              </>
            )}
            {!canOrder && <p className="mt-3 rounded-lg bg-saffron-soft p-3 text-xs">You are signed in as a {user?.role.replace("_", " ").toLowerCase()}. Only customer accounts can place orders.</p>}
          </div>
        </aside>
      </div>

      {inCart && count > 0 && (
        <Link href="/checkout" className="fixed inset-x-4 bottom-4 z-40 flex items-center justify-between rounded-2xl bg-leaf px-5 py-4 font-bold text-white shadow-2xl lg:hidden">
          <span className="flex items-center gap-2"><ShoppingBag className="h-5 w-5" />{count} item{count > 1 ? "s" : ""}</span>
          <span>View cart &middot; {money(subtotal)}</span>
        </Link>
      )}
    </div>
  );
}
