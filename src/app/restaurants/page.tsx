"use client";

import { CardSkeletons, Empty, RestaurantCard } from "@/components/ui";
import { api, type Page, type Restaurant } from "@/lib/api";
import { Search, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function Explore() {
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const city = sp.get("city") ?? "";
  const cuisine = sp.get("cuisine") ?? "";
  const sort = sp.get("sort") ?? "rating";
  const openOnly = sp.get("openOnly") === "true";
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [items, setItems] = useState<Restaurant[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const qs = sp.get("q") ?? "";

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v);
    else p.delete(k);
    router.replace(`/restaurants?${p}`, { scroll: false });
  };

  useEffect(() => {
    api<string[]>("/restaurants/cuisines", { auth: false }).then(setCuisines).catch(() => {});
    api<string[]>("/restaurants/cities", { auth: false }).then(setCities).catch(() => {});
  }, []);

  useEffect(() => {
    let live = true;
    const p = new URLSearchParams({ size: "9", sort, page: "0" });
    if (qs) p.set("q", qs);
    if (city) p.set("city", city);
    if (cuisine) p.set("cuisine", cuisine);
    if (openOnly) p.set("openOnly", "true");
    api<Page<Restaurant>>(`/restaurants?${p}`, { auth: false }).then((r) => {
      if (!live) return;
      setItems(r.items);
      setTotal(r.totalItems);
      setPage(0);
    }).catch(() => live && setItems([]));
    return () => { live = false; };
  }, [qs, city, cuisine, sort, openOnly]);

  const loadMore = async () => {
    setMore(true);
    const p = new URLSearchParams({ size: "9", sort, page: String(page + 1) });
    if (qs) p.set("q", qs);
    if (city) p.set("city", city);
    if (cuisine) p.set("cuisine", cuisine);
    if (openOnly) p.set("openOnly", "true");
    const r = await api<Page<Restaurant>>(`/restaurants?${p}`, { auth: false }).catch(() => null);
    if (r) { setItems((cur) => [...(cur ?? []), ...r.items]); setPage(page + 1); }
    setMore(false);
  };

  const chip = (active: boolean) => `shrink-0 rounded-full border-[1.5px] px-4 py-1.5 text-sm font-semibold transition ${active ? "border-ink bg-ink text-paper" : "border-line bg-paper hover:border-ink"}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-4xl font-semibold">{cuisine ? `${cuisine} near you` : qs ? `Results for "${qs}"` : "All restaurants"}</h1>
      <p className="mt-1 text-muted">{items ? `${total} place${total === 1 ? "" : "s"} delivering${city ? ` in ${city}` : ""}` : "Loading kitchens..."}</p>

      <div className="sticky top-16 z-30 -mx-4 mt-6 space-y-3 bg-cream/95 px-4 py-3 backdrop-blur">
        <div className="flex flex-col gap-2 md:flex-row">
          <form onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }} className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input className="input !pl-10" placeholder="Search restaurants or dishes" value={q} onChange={(e) => setQ(e.target.value)} />
            {q && <button type="button" onClick={() => { setQ(""); set("q", ""); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label="Clear"><X className="h-4 w-4" /></button>}
          </form>
          <select className="input md:w-44" value={city} onChange={(e) => set("city", e.target.value)} aria-label="City">
            <option value="">All cities</option>
            {cities.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className="input md:w-48" value={sort} onChange={(e) => set("sort", e.target.value)} aria-label="Sort">
            <option value="rating">Top rated</option>
            <option value="time">Fastest delivery</option>
            <option value="fee">Lowest delivery fee</option>
            <option value="name">A to Z</option>
          </select>
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          <button className={chip(!cuisine)} onClick={() => set("cuisine", "")}>All</button>
          {cuisines.map((c) => <button key={c} className={chip(cuisine === c)} onClick={() => set("cuisine", cuisine === c ? "" : c)}>{c}</button>)}
          <button className={chip(openOnly)} onClick={() => set("openOnly", openOnly ? "" : "true")}>Open now</button>
        </div>
      </div>

      <div className="mt-6">
        {items === null ? <CardSkeletons /> : items.length === 0 ? (
          <Empty title="Nothing matches that" hint="Try another dish, remove a filter or pick a different city." action={<button className="btn btn-ghost" onClick={() => router.replace("/restaurants")}>Clear filters</button>} />
        ) : (
          <>
            <div className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">{items.map((r) => <RestaurantCard key={r.id} r={r} />)}</div>
            {items.length < total && <div className="mt-10 text-center"><button className="btn btn-ghost" onClick={loadMore} disabled={more}>{more ? "Loading..." : `Show more (${total - items.length} left)`}</button></div>}
          </>
        )}
      </div>
    </div>
  );
}

export default function RestaurantsPage() {
  return <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-10"><CardSkeletons /></div>}><Explore /></Suspense>;
}
