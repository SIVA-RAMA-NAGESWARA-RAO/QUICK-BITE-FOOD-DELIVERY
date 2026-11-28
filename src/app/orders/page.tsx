"use client";

import { useAuth } from "@/components/providers";
import { CardSkeletons, Empty, StatusBadge } from "@/components/ui";
import { api, money, timeAgo, type Order, type Page } from "@/lib/api";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function MyOrders() {
  const { user, ready } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<Page<Order> | null>(null);
  const [page, setPage] = useState(0);

  useEffect(() => { if (ready && !user) router.replace("/login?next=/orders"); }, [ready, user, router]);
  useEffect(() => {
    if (!user) return;
    const load = () => api<Page<Order>>(`/orders/my?page=${page}&size=8`).then(setData).catch(() => setData({ items: [], page: 0, size: 8, totalItems: 0, totalPages: 0 }));
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [user, page]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="font-display text-4xl font-semibold">Your orders</h1>
      <div className="mt-8 space-y-3">
        {!data ? <CardSkeletons n={3} /> : data.items.length === 0 ? <Empty title="No orders yet" hint="Your first order is a few taps away." action={<Link href="/restaurants" className="btn btn-primary">Find food</Link>} /> : data.items.map((o) => (
          <Link key={o.id} href={`/orders/${o.id}`} className="card group flex items-center justify-between gap-4 p-5 transition hover:border-ink">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate font-bold">{o.restaurantName}</h2>
                <StatusBadge status={o.status} />
              </div>
              <p className="mt-1 truncate text-sm text-muted">{o.items.map((i) => `${i.quantity} x ${i.name}`).join(", ")}</p>
              <p className="mt-1 text-xs text-muted">{o.orderNumber} &middot; {timeAgo(o.createdAt)}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span className="font-bold">{money(o.total)}</span>
              <ChevronRight className="h-5 w-5 text-muted transition group-hover:translate-x-0.5" />
            </div>
          </Link>
        ))}
      </div>
      {data && data.totalPages > 1 && (
        <div className="mt-8 flex items-center justify-center gap-3 text-sm">
          <button className="btn btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-muted">Page {page + 1} of {data.totalPages}</span>
          <button className="btn btn-ghost" disabled={page + 1 >= data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
