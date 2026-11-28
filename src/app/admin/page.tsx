"use client";

import { useAuth, useToast } from "@/components/providers";
import { Empty, StatusBadge } from "@/components/ui";
import { ApiFail, api, money, timeAgo, type Analytics, type Order, type Page, type Payment, type User } from "@/lib/api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Summary = { successful: number; failed: number; refunded: number; collected: number; refundedAmount: number };

export default function Admin() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [users, setUsers] = useState<Page<User> | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [sum, setSum] = useState<Summary | null>(null);
  const [an, setAn] = useState<Analytics | null>(null);
  const [q, setQ] = useState("");

  const loadUsers = useCallback((term = "") => api<Page<User>>(`/auth/users?size=50${term ? `&q=${encodeURIComponent(term)}` : ""}`).then(setUsers).catch(() => {}), []);
  useEffect(() => { if (ready && !user) router.replace("/login?next=/admin"); }, [ready, user, router]);
  useEffect(() => {
    if (user?.role !== "ADMIN") return;
    loadUsers();
    api<Page<Order>>("/orders?size=10").then((p) => setOrders(p.items)).catch(() => setOrders([]));
    api<Page<Payment>>("/payments?size=10").then((p) => setPayments(p.items)).catch(() => setPayments([]));
    api<Summary>("/payments/summary").then(setSum).catch(() => {});
    api<Analytics>("/orders/analytics").then(setAn).catch(() => {});
  }, [user, loadUsers]);

  if (!ready || !user) return <div className="mx-auto max-w-6xl px-4 py-10"><div className="skeleton h-96" /></div>;
  if (user.role !== "ADMIN") return <div className="px-4 py-20"><Empty title="Admins only" hint="Your role does not have access to this console." action={<Link href="/" className="btn btn-ink">Go home</Link>} /></div>;

  const toggle = async (u: User) => {
    try { await api(`/auth/users/${u.id}/status`, { method: "PATCH", body: { enabled: !u.enabled } }); toast(u.enabled ? `${u.name} disabled` : `${u.name} enabled`); loadUsers(q); } catch (e) { toast(e instanceof ApiFail ? e.message : "Failed", "err"); }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="text-sm font-semibold text-muted">Admin console</p>
      <h1 className="font-display text-4xl font-semibold">Platform overview</h1>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[["Gross order value", money(an?.revenue ?? 0)], ["Orders", String(an?.totalOrders ?? 0)], ["Payments collected", money(sum?.collected ?? 0)], ["Refunded", money(sum?.refundedAmount ?? 0)]].map(([k, v]) => <div key={k} className="card p-5"><p className="text-xs font-bold uppercase tracking-wider text-muted">{k}</p><p className="font-display mt-1 text-3xl font-semibold">{v}</p></div>)}
      </div>

      <section className="mt-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl font-semibold">Users</h2>
          <form onSubmit={(e) => { e.preventDefault(); loadUsers(q); }}><input className="input !w-64" placeholder="Search name or e-mail" value={q} onChange={(e) => setQ(e.target.value)} /></form></div>
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-cream text-xs uppercase tracking-wider text-muted"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">E-mail</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Last login</th><th className="px-4 py-3" /></tr></thead>
            <tbody className="divide-y divide-line">
              {users?.items.map((u) => (
                <tr key={u.id} className={u.enabled ? "" : "bg-stone-100 text-muted"}>
                  <td className="px-4 py-3 font-semibold">{u.name}</td><td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3"><span className="rounded-md bg-saffron-soft px-2 py-0.5 text-xs font-semibold">{u.role.replace("_", " ")}</span></td>
                  <td className="px-4 py-3 text-muted">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : "never"}</td>
                  <td className="px-4 py-3 text-right">{u.id !== user.id && <button className={`btn btn-ghost !px-3 !py-1.5 text-xs ${u.enabled ? "!text-tomato-dark" : "!text-leaf"}`} onClick={() => toggle(u)}>{u.enabled ? "Disable" : "Enable"}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="font-display mb-3 text-2xl font-semibold">Recent orders</h2>
          <div className="card divide-y divide-line">
            {orders?.length === 0 && <p className="p-6 text-center text-sm text-muted">No orders yet.</p>}
            {orders?.map((o) => <div key={o.id} className="flex items-center justify-between gap-3 p-4 text-sm"><div className="min-w-0"><p className="truncate font-semibold">{o.orderNumber} &middot; {o.restaurantName}</p><p className="text-xs text-muted">{o.customerName} &middot; {timeAgo(o.createdAt)}</p></div><div className="flex shrink-0 items-center gap-3"><StatusBadge status={o.status} /><b>{money(o.total)}</b></div></div>)}
          </div>
        </section>
        <section>
          <h2 className="font-display mb-3 text-2xl font-semibold">Payment ledger</h2>
          <div className="card divide-y divide-line">
            {payments?.length === 0 && <p className="p-6 text-center text-sm text-muted">No payments yet.</p>}
            {payments?.map((p) => <div key={p.id} className="flex items-center justify-between gap-3 p-4 text-sm"><div className="min-w-0"><p className="truncate font-mono text-xs font-semibold">{p.transactionRef}</p><p className="text-xs text-muted">Order #{p.orderId} &middot; {p.method} {p.instrument ? `- ${p.instrument}` : ""}</p>{p.failureReason && <p className="text-xs text-tomato-dark">{p.failureReason}</p>}</div><div className="flex shrink-0 items-center gap-3"><span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${p.status === "SUCCESS" || p.status === "AUTHORIZED" ? "bg-leaf-soft text-leaf" : p.status === "REFUNDED" ? "bg-saffron-soft text-amber-900" : "bg-tomato-soft text-tomato-dark"}`}>{p.status}</span><b>{money(p.amount)}</b></div></div>)}
          </div>
        </section>
      </div>
    </div>
  );
}
