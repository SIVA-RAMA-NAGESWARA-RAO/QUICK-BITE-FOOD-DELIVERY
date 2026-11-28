"use client";

import { useAuth, useToast } from "@/components/providers";
import { Empty, Spinner, StatusBadge } from "@/components/ui";
import { ApiFail, STATUS_LABEL, api, clock, money, type Order, type OrderStatus } from "@/lib/api";
import { Check, CircleDot, MapPin, Receipt, X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

const HAPPY: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

function Tracking() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const placed = useSearchParams().get("placed") === "1";
  const [o, setO] = useState<Order | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<Order>(`/orders/${id}`).then(setO).catch((e) => setErr(e instanceof ApiFail ? e.message : "Failed to load")), [id]);
  useEffect(() => { if (ready && !user) router.replace(`/login?next=/orders/${id}`); }, [ready, user, router, id]);
  useEffect(() => {
    if (!user) return;
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [user, load]);

  if (err) return <div className="px-4 py-20"><Empty title="Cannot open this order" hint={err} action={<Link href="/orders" className="btn btn-ink">My orders</Link>} /></div>;
  if (!o) return <div className="mx-auto max-w-3xl px-4 py-10"><div className="skeleton h-72" /></div>;

  const failed = o.status === "REJECTED" || o.status === "CANCELLED" || o.status === "PAYMENT_FAILED";
  const stepIdx = HAPPY.indexOf(o.status);
  const at = (s: OrderStatus) => o.timeline.find((e) => e.status === s);

  const cancel = async () => {
    if (!window.confirm("Cancel this order? Your payment will be refunded.")) return;
    setBusy(true);
    try { setO(await api<Order>(`/orders/${o.id}/cancel`, { method: "POST", body: {} })); toast("Order cancelled and refunded"); } catch (e) { toast(e instanceof ApiFail ? e.message : "Could not cancel", "err"); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      {placed && <div className="rise mb-6 rounded-2xl border-[1.5px] border-leaf bg-leaf-soft p-5"><p className="font-display text-2xl font-semibold text-leaf">Order placed!</p><p className="text-sm text-leaf/90">Payment confirmed. The kitchen has been notified and this page updates live.</p></div>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-muted">{o.orderNumber}</p>
          <h1 className="font-display text-4xl font-semibold">{o.restaurantName}</h1>
        </div>
        <StatusBadge status={o.status} />
      </div>

      {!failed && o.status !== "DELIVERED" && o.estimatedDeliveryAt && (
        <div className="card mt-6 flex items-center justify-between p-5">
          <div><p className="text-xs font-bold uppercase tracking-wider text-muted">Estimated arrival</p><p className="font-display text-3xl font-semibold">{clock(o.estimatedDeliveryAt)}</p></div>
          <span className="flex items-center gap-2 text-sm font-semibold text-tomato"><span className="live-dot h-2.5 w-2.5 rounded-full bg-tomato" /> Live</span>
        </div>
      )}

      <section className="card mt-6 p-6">
        <h2 className="font-bold">Tracking</h2>
        {failed ? (
          <div className="mt-4 rounded-xl bg-tomato-soft p-4 text-sm text-tomato-dark">
            <p className="flex items-center gap-2 font-bold"><X className="h-4 w-4" />{STATUS_LABEL[o.status]}</p>
            <p className="mt-1">{o.timeline[o.timeline.length - 1]?.note}</p>
            {o.paymentStatus === "REFUNDED" && <p className="mt-2 font-semibold">Your {money(o.total)} was refunded to the original payment method.</p>}
          </div>
        ) : (
          <ol className="mt-5">
            {HAPPY.map((s, i) => {
              const done = i <= stepIdx;
              const e = at(s);
              return (
                <li key={s} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < HAPPY.length - 1 && <span className={`absolute left-[13px] top-7 h-[calc(100%-1.75rem)] w-0.5 ${i < stepIdx ? "bg-leaf" : "bg-line"}`} />}
                  <span className={`relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 ${done ? "border-leaf bg-leaf text-white" : "border-line bg-paper text-muted"}`}>
                    {done && i < stepIdx || s === "DELIVERED" && done ? <Check className="h-4 w-4" /> : done ? <CircleDot className="h-4 w-4" /> : null}
                  </span>
                  <div>
                    <p className={`font-semibold ${done ? "" : "text-muted"}`}>{STATUS_LABEL[s]}{e && <span className="ml-2 text-xs font-normal text-muted">{clock(e.at)}</span>}</p>
                    {e?.note && <p className="text-sm text-muted">{e.note}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {o.status === "PLACED" && <button onClick={cancel} disabled={busy} className="btn btn-ghost mt-6 !border-tomato !text-tomato-dark hover:!bg-tomato-soft">{busy && <Spinner />}Cancel order</button>}
      </section>

      <section className="card mt-6 p-6">
        <h2 className="flex items-center gap-2 font-bold"><Receipt className="h-4 w-4" />Bill</h2>
        <ul className="mt-4 space-y-2 text-sm">
          {o.items.map((i) => <li key={i.menuItemId} className="flex justify-between"><span>{i.quantity} x {i.name}</span><span>{money(i.lineTotal)}</span></li>)}
        </ul>
        <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Items</dt><dd>{money(o.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{money(o.deliveryFee)}</dd></div>
          {o.discount > 0 && <div className="flex justify-between text-leaf"><dt>Promo {o.promoCode}</dt><dd>-{money(o.discount)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-2 text-base font-bold"><dt>Total</dt><dd>{money(o.total)}</dd></div>
        </dl>
        <p className="mt-4 text-xs text-muted">Paid by {o.paymentMethod}{o.paymentRef ? ` - ${o.paymentRef}` : ""} &middot; payment {o.paymentStatus?.toLowerCase() ?? "pending"}</p>
        <p className="mt-3 flex items-start gap-1.5 text-sm text-muted"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{o.deliveryAddress}</p>
      </section>
    </div>
  );
}

export default function OrderPage() {
  return <Suspense><Tracking /></Suspense>;
}
