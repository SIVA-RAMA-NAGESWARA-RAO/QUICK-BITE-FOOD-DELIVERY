"use client";

import { useAuth, useToast } from "@/components/providers";
import { Empty, Field, Spinner, StatusBadge, VegMark } from "@/components/ui";
import { ApiFail, STATUS_LABEL, api, money, timeAgo, type Analytics, type MenuItem, type Order, type OrderStatus, type Page, type Restaurant } from "@/lib/api";
import { BarChart3, ChefHat, Pencil, Plus, Store, Trash2, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Tab = "orders" | "menu" | "restaurants" | "insights";
const NEXT_LABEL: Partial<Record<OrderStatus, string>> = { ACCEPTED: "Accept order", PREPARING: "Start preparing", OUT_FOR_DELIVERY: "Hand to rider", DELIVERED: "Mark delivered" };
const blankItem = { name: "", description: "", price: "", category: "", veg: true };
const blankRestaurant = { name: "", description: "", cuisine: "", city: "", address: "", imageUrl: "", deliveryFee: "30", avgDeliveryMinutes: "30" };

export default function Dashboard() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("orders");

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace("/login?next=/dashboard");
  }, [ready, user, router]);

  if (!ready || !user) return <div className="mx-auto max-w-6xl px-4 py-10"><div className="skeleton h-96" /></div>;
  if (user.role === "CUSTOMER") return <div className="px-4 py-20"><Empty title="Restaurant accounts only" hint="This area is for restaurant owners." action={<Link href="/register?role=RESTAURANT_OWNER" className="btn btn-ink">Create a restaurant account</Link>} /></div>;

  const tabs: [Tab, string, typeof Store][] = [["orders", "Orders", ChefHat], ["menu", "Menu", UtensilsCrossed], ["restaurants", "Restaurants", Store], ["insights", "Insights", BarChart3]];
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="text-sm font-semibold text-muted">Kitchen dashboard</p>
      <h1 className="font-display text-4xl font-semibold">Hello, {user.name.split(" ")[0]}</h1>
      <div className="no-scrollbar mt-6 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([t, label, Icon]) => (
          <button key={t} onClick={() => setTab(t)} className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold ${tab === t ? "border-tomato text-tomato" : "border-transparent text-muted hover:text-ink"}`}><Icon className="h-4 w-4" />{label}</button>
        ))}
      </div>
      <div className="mt-8">
        {tab === "orders" && <OrdersBoard />}
        {tab === "menu" && <MenuManager />}
        {tab === "restaurants" && <Restaurants />}
        {tab === "insights" && <Insights />}
      </div>
    </div>
  );
}

function OrdersBoard() {
  const toast = useToast();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const load = useCallback(() => api<Page<Order>>("/orders/incoming?size=50").then((p) => setOrders(p.items)).catch(() => setOrders([])), []);
  useEffect(() => { load(); const t = setInterval(load, 6000); return () => clearInterval(t); }, [load]);

  const act = async (o: Order, fn: () => Promise<Order>, ok: string) => {
    setBusy(o.id);
    try { await fn(); toast(ok); await load(); } catch (e) { toast(e instanceof ApiFail ? e.message : "Action failed", "err"); await load(); } finally { setBusy(null); }
  };
  const reject = (o: Order) => {
    const note = window.prompt("Reason for rejecting (shown to the customer). The payment is refunded automatically.", "Kitchen is too busy right now");
    if (note !== null) act(o, () => api<Order>(`/orders/${o.id}/reject`, { method: "POST", body: { note } }), "Order rejected and refunded");
  };

  if (!orders) return <div className="skeleton h-64" />;
  const cols: [string, OrderStatus[], string][] = [["New", ["PLACED"], "bg-saffron-soft"], ["In the kitchen", ["ACCEPTED", "PREPARING"], "bg-orange-100"], ["On the way", ["OUT_FOR_DELIVERY"], "bg-indigo-100"], ["Finished", ["DELIVERED", "REJECTED", "CANCELLED"], "bg-stone-200"]];
  if (!orders.length) return <Empty title="No orders yet" hint="New orders appear here within seconds of being paid. This board refreshes automatically." />;

  return (
    <div className="grid gap-4 lg:grid-cols-4">
      {cols.map(([title, sts, tone]) => {
        const list = orders.filter((o) => sts.includes(o.status)).slice(0, title === "Finished" ? 8 : 30);
        return (
          <div key={title} className="min-w-0">
            <div className={`mb-3 flex items-center justify-between rounded-lg px-3 py-2 text-sm font-bold ${tone}`}>{title}<span className="rounded-md bg-paper/70 px-1.5 text-xs">{list.length}</span></div>
            <div className="space-y-3">
              {list.map((o) => {
                const next = o.nextStatuses.find((s) => NEXT_LABEL[s]);
                return (
                  <div key={o.id} className="card rise p-4 text-sm">
                    <div className="flex items-start justify-between gap-2"><span className="font-bold">{o.orderNumber}</span><span className="text-xs text-muted">{timeAgo(o.createdAt)}</span></div>
                    <p className="text-xs text-muted">{o.restaurantName} &middot; {o.customerName}</p>
                    <ul className="mt-2 space-y-0.5">{o.items.map((i) => <li key={i.menuItemId}><b>{i.quantity}x</b> {i.name}</li>)}</ul>
                    {o.notes && <p className="mt-2 rounded-md bg-saffron-soft px-2 py-1 text-xs">Note: {o.notes}</p>}
                    <p className="mt-2 text-xs text-muted">{o.deliveryAddress}</p>
                    <div className="mt-2 flex items-center justify-between"><span className="font-bold">{money(o.total)}</span><span className="text-xs text-muted">{o.paymentMethod} &middot; {o.paymentStatus?.toLowerCase()}</span></div>
                    {o.nextStatuses.length > 0 ? (
                      <div className="mt-3 flex gap-2">
                        {next && <button disabled={busy === o.id} className="btn btn-primary flex-1 !px-2 !py-2" onClick={() => act(o, () => api<Order>(`/orders/${o.id}/status`, { method: "PATCH", body: { status: next } }), `${STATUS_LABEL[next]}`)}>{busy === o.id ? <Spinner /> : NEXT_LABEL[next]}</button>}
                        {o.status === "PLACED" && <button disabled={busy === o.id} className="btn btn-ghost !px-3 !py-2 !text-tomato-dark" onClick={() => reject(o)}>Reject</button>}
                      </div>
                    ) : <div className="mt-2"><StatusBadge status={o.status} /></div>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function useMine() {
  const [list, setList] = useState<Restaurant[] | null>(null);
  const reload = useCallback(() => api<Restaurant[]>("/restaurants/manage/mine").then(setList).catch(() => setList([])), []);
  useEffect(() => { reload(); }, [reload]);
  return { list, reload };
}

function MenuManager() {
  const toast = useToast();
  const { list } = useMine();
  const [rid, setRid] = useState<number | null>(null);
  const [items, setItems] = useState<MenuItem[] | null>(null);
  const [form, setForm] = useState<(typeof blankItem & { id?: number }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = rid ?? list?.[0]?.id ?? null;

  const load = useCallback(() => { if (current) api<MenuItem[]>(`/restaurants/${current}/menu`, { auth: false }).then(setItems).catch(() => setItems([])); }, [current]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (i: MenuItem) => {
    setItems((cur) => cur?.map((x) => (x.id === i.id ? { ...x, available: !x.available } : x)) ?? null);
    try { await api(`/restaurants/menu-items/${i.id}/availability`, { method: "PATCH", body: { available: !i.available } }); toast(i.available ? `${i.name} marked sold out` : `${i.name} is back on the menu`); } catch (e) { toast(e instanceof ApiFail ? e.message : "Failed", "err"); load(); }
  };
  const remove = async (i: MenuItem) => {
    if (!window.confirm(`Delete ${i.name}?`)) return;
    try { await api(`/restaurants/menu-items/${i.id}`, { method: "DELETE" }); toast("Dish deleted"); load(); } catch (e) { toast(e instanceof ApiFail ? e.message : "Failed", "err"); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !current) return;
    setBusy(true); setError("");
    const body = { name: form.name, description: form.description || undefined, price: Number(form.price), category: form.category, veg: form.veg };
    try {
      if (form.id) await api(`/restaurants/menu-items/${form.id}`, { method: "PUT", body });
      else await api(`/restaurants/${current}/menu`, { method: "POST", body });
      toast(form.id ? "Dish updated" : "Dish added"); setForm(null); load();
    } catch (err) { setError(err instanceof ApiFail ? err.full : "Failed"); } finally { setBusy(false); }
  };

  if (!list) return <div className="skeleton h-64" />;
  if (!list.length) return <Empty title="Create a restaurant first" hint="Open the Restaurants tab to add your first kitchen." />;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select className="input !w-auto" value={current ?? ""} onChange={(e) => setRid(Number(e.target.value))} aria-label="Restaurant">{list.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <button className="btn btn-primary" onClick={() => { setForm({ ...blankItem }); setError(""); }}><Plus className="h-4 w-4" />Add dish</button>
      </div>

      {form && (
        <form onSubmit={save} className="card rise mt-5 grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Dish name"><input className="input" required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Category"><input className="input" required maxLength={60} placeholder="Starters, Mains..." value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
          <Field label="Price (INR)"><input className="input" type="number" step="0.5" min="1" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="Type"><div className="flex gap-2">{[true, false].map((v) => <button type="button" key={String(v)} onClick={() => setForm({ ...form, veg: v })} className={`flex flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] py-2.5 text-sm font-semibold ${form.veg === v ? "border-ink bg-saffron-soft" : "border-line"}`}><VegMark veg={v} />{v ? "Veg" : "Non-veg"}</button>)}</div></Field>
          <div className="sm:col-span-2"><Field label="Description"><input className="input" maxLength={400} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field></div>
          {error && <p role="alert" className="rounded-lg bg-tomato-soft px-3 py-2 text-sm font-medium text-tomato-dark sm:col-span-2">{error}</p>}
          <div className="flex gap-2 sm:col-span-2"><button className="btn btn-primary" disabled={busy}>{busy && <Spinner />}{form.id ? "Save changes" : "Add dish"}</button><button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}

      <div className="card mt-5 overflow-hidden">
        {!items ? <div className="skeleton h-40" /> : items.length === 0 ? <p className="p-8 text-center text-muted">No dishes yet. Add your first one.</p> : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-cream text-xs uppercase tracking-wider text-muted"><tr><th className="px-4 py-3">Dish</th><th className="hidden px-4 py-3 sm:table-cell">Category</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Available</th><th className="px-4 py-3" /></tr></thead>
            <tbody className="divide-y divide-line">
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-3"><span className="flex items-center gap-2 font-semibold"><VegMark veg={i.veg} />{i.name}</span></td>
                  <td className="hidden px-4 py-3 text-muted sm:table-cell">{i.category}</td>
                  <td className="px-4 py-3 font-semibold">{money(i.price)}</td>
                  <td className="px-4 py-3"><button role="switch" aria-checked={i.available} onClick={() => toggle(i)} className={`relative h-6 w-11 rounded-full transition ${i.available ? "bg-leaf" : "bg-stone-300"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${i.available ? "left-[22px]" : "left-0.5"}`} /></button></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <button className="rounded-lg p-2 hover:bg-black/5" aria-label={`Edit ${i.name}`} onClick={() => { setForm({ id: i.id, name: i.name, description: i.description ?? "", price: String(i.price), category: i.category, veg: i.veg }); setError(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Pencil className="h-4 w-4" /></button>
                    <button className="rounded-lg p-2 text-tomato-dark hover:bg-tomato-soft" aria-label={`Delete ${i.name}`} onClick={() => remove(i)}><Trash2 className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function Restaurants() {
  const toast = useToast();
  const { list, reload } = useMine();
  const [form, setForm] = useState<typeof blankRestaurant | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const setOpen = async (r: Restaurant) => {
    try { await api(`/restaurants/${r.id}/open`, { method: "PATCH", body: { open: !r.open } }); toast(r.open ? `${r.name} is now closed` : `${r.name} is open for orders`); reload(); } catch (e) { toast(e instanceof ApiFail ? e.message : "Failed", "err"); }
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setError("");
    try {
      await api("/restaurants", { method: "POST", body: { ...form, deliveryFee: Number(form.deliveryFee), avgDeliveryMinutes: Number(form.avgDeliveryMinutes) } });
      toast("Restaurant created"); setForm(null); reload();
    } catch (err) { setError(err instanceof ApiFail ? err.full : "Failed"); } finally { setBusy(false); }
  };
  const del = async (r: Restaurant) => {
    if (!window.confirm(`Delete ${r.name} and its whole menu?`)) return;
    try { await api(`/restaurants/${r.id}`, { method: "DELETE" }); toast("Restaurant deleted"); reload(); } catch (e) { toast(e instanceof ApiFail ? e.message : "Failed", "err"); }
  };
  const f = (k: keyof typeof blankRestaurant) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form!, [k]: e.target.value });

  return (
    <div>
      <div className="flex justify-end"><button className="btn btn-primary" onClick={() => { setForm({ ...blankRestaurant }); setError(""); }}><Plus className="h-4 w-4" />New restaurant</button></div>
      {form && (
        <form onSubmit={create} className="card rise mt-5 grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Name"><input className="input" required value={form.name} onChange={f("name")} /></Field>
          <Field label="Cuisine"><input className="input" required placeholder="Italian, Biryani..." value={form.cuisine} onChange={f("cuisine")} /></Field>
          <Field label="City"><input className="input" required value={form.city} onChange={f("city")} /></Field>
          <Field label="Address"><input className="input" required value={form.address} onChange={f("address")} /></Field>
          <Field label="Delivery fee (INR)"><input className="input" type="number" min="0" required value={form.deliveryFee} onChange={f("deliveryFee")} /></Field>
          <Field label="Average delivery time (min)"><input className="input" type="number" min="5" max="180" required value={form.avgDeliveryMinutes} onChange={f("avgDeliveryMinutes")} /></Field>
          <div className="sm:col-span-2"><Field label="Photo URL (optional)"><input className="input" value={form.imageUrl} onChange={f("imageUrl")} placeholder="https://..." /></Field></div>
          <div className="sm:col-span-2"><Field label="Short description"><input className="input" maxLength={600} value={form.description} onChange={f("description")} /></Field></div>
          {error && <p role="alert" className="rounded-lg bg-tomato-soft px-3 py-2 text-sm font-medium text-tomato-dark sm:col-span-2">{error}</p>}
          <div className="flex gap-2 sm:col-span-2"><button className="btn btn-primary" disabled={busy}>{busy && <Spinner />}Create</button><button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {!list ? <div className="skeleton h-32" /> : list.map((r) => (
          <div key={r.id} className="card flex items-center gap-4 p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.imageUrl ?? ""} alt="" className="h-20 w-20 shrink-0 rounded-xl bg-line object-cover" />
            <div className="min-w-0 flex-1">
              <Link href={`/restaurants/${r.id}`} className="block truncate font-bold hover:text-tomato">{r.name}</Link>
              <p className="truncate text-sm text-muted">{r.cuisine} &middot; {r.city}</p>
              <div className="mt-2 flex items-center gap-3 text-xs">
                <button role="switch" aria-checked={r.open} onClick={() => setOpen(r)} className={`relative h-6 w-11 rounded-full transition ${r.open ? "bg-leaf" : "bg-stone-300"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${r.open ? "left-[22px]" : "left-0.5"}`} /></button>
                <span className="font-semibold">{r.open ? "Accepting orders" : "Closed"}</span>
                <button className="ml-auto text-tomato-dark hover:underline" onClick={() => del(r)}>Delete</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Insights() {
  const [a, setA] = useState<Analytics | null>(null);
  useEffect(() => { api<Analytics>("/orders/analytics").then(setA).catch(() => {}); }, []);
  if (!a) return <div className="skeleton h-64" />;
  const max = Math.max(1, ...a.topItems.map((t) => t.quantity));
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[["Revenue", money(a.revenue)], ["Orders", String(a.totalOrders)], ["In progress", String(a.activeOrders)], ["Average order", money(a.averageOrderValue)]].map(([k, v]) => <div key={k} className="card p-5"><p className="text-xs font-bold uppercase tracking-wider text-muted">{k}</p><p className="font-display mt-1 text-3xl font-semibold">{v}</p></div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="font-bold">Best sellers</h3>
          {a.topItems.length === 0 ? <p className="mt-3 text-sm text-muted">Sales will show up here after the first orders.</p> : <ul className="mt-4 space-y-3">{a.topItems.map((t) => <li key={t.name}><div className="flex justify-between text-sm"><span className="font-semibold">{t.name}</span><span className="text-muted">{t.quantity} sold</span></div><div className="mt-1 h-2 rounded-full bg-line"><div className="h-full rounded-full bg-tomato" style={{ width: `${(t.quantity / max) * 100}%` }} /></div></li>)}</ul>}
        </div>
        <div className="card p-5">
          <h3 className="font-bold">Orders by status</h3>
          <ul className="mt-4 space-y-2 text-sm">{Object.entries(a.byStatus).map(([s, n]) => <li key={s} className="flex items-center justify-between"><StatusBadge status={s as OrderStatus} /><span className="font-bold">{n}</span></li>)}{Object.keys(a.byStatus).length === 0 && <li className="text-muted">No orders yet.</li>}</ul>
        </div>
      </div>
    </div>
  );
}
