"use client";

import { CardSkeletons, FOOD_PHOTO, RestaurantCard } from "@/components/ui";
import { api, type Page, type Restaurant } from "@/lib/api";
import { ArrowRight, MapPin, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const CRAVINGS = [
  { label: "Burgers", cuisine: "American", img: FOOD_PHOTO.burger },
  { label: "Biryani", cuisine: "Biryani", img: FOOD_PHOTO.biryani },
  { label: "Pizza", cuisine: "Italian", img: FOOD_PHOTO.pizza },
  { label: "Sushi", cuisine: "Japanese", img: FOOD_PHOTO.sushi },
  { label: "Dosa", cuisine: "South Indian", img: FOOD_PHOTO.dosa },
  { label: "Desserts", cuisine: "Desserts", img: FOOD_PHOTO.dessert },
];

export default function Home() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [cities, setCities] = useState<string[]>([]);
  const [top, setTop] = useState<Restaurant[] | null>(null);

  useEffect(() => {
    api<string[]>("/restaurants/cities", { auth: false }).then(setCities).catch(() => {});
    api<Page<Restaurant>>("/restaurants?size=6&sort=rating", { auth: false }).then((p) => setTop(p.items)).catch(() => setTop([]));
  }, []);

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (city) p.set("city", city);
    router.push(`/restaurants?${p}`);
  };

  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-10 pt-10 md:grid-cols-[1.1fr_1fr] md:pt-16">
        <div className="rise">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold text-muted">
            <span className="live-dot h-2 w-2 rounded-full bg-tomato" /> Kitchens are open in Bengaluru &amp; Chennai
          </p>
          <h1 className="font-display text-[2.6rem] font-semibold leading-[1.04] tracking-tight sm:text-6xl">
            Hungry? Dinner is <span className="relative whitespace-nowrap text-tomato">30 minutes<svg className="absolute -bottom-2 left-0 w-full" viewBox="0 0 200 8" fill="none" preserveAspectRatio="none" aria-hidden><path d="M2 5c40-4 100-4 196-1" stroke="#f4b73a" strokeWidth="3.5" strokeLinecap="round" /></svg></span> away.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">Order from the places your neighbourhood actually eats at. Pay once, track every step, and get a refund automatically if the kitchen can&apos;t make it.</p>

          <form onSubmit={go} className="mt-8 flex flex-col gap-2 rounded-2xl border-[1.5px] border-ink bg-paper p-2 shadow-[4px_4px_0_var(--color-ink)] sm:flex-row">
            <label className="flex items-center gap-2 rounded-xl px-3 sm:w-44">
              <MapPin className="h-4 w-4 shrink-0 text-tomato" />
              <select value={city} onChange={(e) => setCity(e.target.value)} className="w-full bg-transparent py-3 text-sm font-semibold outline-none" aria-label="City">
                <option value="">All cities</option>
                {cities.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="flex flex-1 items-center gap-2 border-line px-3 sm:border-l">
              <Search className="h-4 w-4 shrink-0 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a restaurant or a dish, like biryani" className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted/70" />
            </label>
            <button className="btn btn-primary">Find food</button>
          </form>

          <dl className="mt-9 flex gap-8 text-sm">
            {[["6", "partner kitchens"], ["~30 min", "average delivery"], ["Auto-refund", "if an order is rejected"]].map(([a, b]) => (
              <div key={b}><dt className="font-display text-2xl font-semibold">{a}</dt><dd className="text-muted">{b}</dd></div>
            ))}
          </dl>
        </div>

        <div className="relative rise" style={{ animationDelay: "0.1s" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={FOOD_PHOTO.hero} alt="A spread of dishes on a table" className="aspect-[4/4.4] w-full rounded-[1.75rem] border-[1.5px] border-ink object-cover shadow-[8px_8px_0_var(--color-saffron)]" />
          <div className="absolute -left-4 bottom-8 w-60 rotate-[-2deg] rounded-2xl border-[1.5px] border-ink bg-paper p-4 shadow-lg">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Order QB10234</p>
            <p className="mt-1 font-semibold">Out for delivery</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-line"><div className="h-full w-[78%] rounded-full bg-tomato" /></div>
            <p className="mt-2 text-xs text-muted">Arriving in about 8 min</p>
          </div>
        </div>
      </section>

      <section className="mx-auto mt-10 max-w-6xl px-4">
        <h2 className="font-display text-3xl font-semibold">What are you craving?</h2>
        <div className="no-scrollbar mt-6 flex gap-5 overflow-x-auto pb-2">
          {CRAVINGS.map((c) => (
            <Link key={c.label} href={`/restaurants?cuisine=${encodeURIComponent(c.cuisine)}`} className="group flex w-28 shrink-0 flex-col items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.img} alt="" className="h-28 w-28 rounded-full border-[1.5px] border-line object-cover transition duration-300 group-hover:scale-105 group-hover:border-ink" />
              <span className="text-sm font-semibold group-hover:text-tomato">{c.label}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-6xl px-4">
        <div className="mb-6 flex items-end justify-between">
          <h2 className="font-display text-3xl font-semibold">Top rated right now</h2>
          <Link href="/restaurants" className="flex items-center gap-1 text-sm font-semibold text-tomato hover:underline">See all <ArrowRight className="h-4 w-4" /></Link>
        </div>
        {top === null ? <CardSkeletons /> : top.length === 0 ? <p className="text-muted">No restaurants yet.</p> : (
          <div className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">{top.map((r) => <RestaurantCard key={r.id} r={r} />)}</div>
        )}
      </section>

      <section className="mx-auto mt-20 max-w-6xl px-4">
        <div className="grid gap-px overflow-hidden rounded-2xl border-[1.5px] border-line bg-line md:grid-cols-3">
          {[["01", "Pick a kitchen", "Search by restaurant, cuisine or even a dish name. Menus update live when a kitchen runs out of something."],
            ["02", "Pay safely", "UPI, card, wallet or cash on delivery. Every payment is idempotent, so a double tap never charges you twice."],
            ["03", "Track it", "Follow the order from accepted to delivered. If the restaurant rejects it, the refund starts instantly."]].map(([n, t, d]) => (
            <div key={n} className="bg-paper p-7">
              <span className="font-display text-5xl font-semibold text-saffron">{n}</span>
              <h3 className="mt-3 text-lg font-bold">{t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-20 max-w-6xl px-4">
        <div className="relative overflow-hidden rounded-3xl bg-ink px-8 py-12 text-paper md:px-14">
          <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-tomato/90" aria-hidden />
          <div className="absolute -bottom-16 right-24 h-40 w-40 rounded-full bg-saffron" aria-hidden />
          <div className="relative max-w-lg">
            <h2 className="font-display text-4xl font-semibold leading-tight">Run a kitchen? Fill the lunch rush.</h2>
            <p className="mt-3 text-paper/70">Manage your menu, mark dishes sold out in one tap, accept or reject orders and see what sells. No hardware needed.</p>
            <Link href="/register?role=RESTAURANT_OWNER" className="btn btn-primary mt-7">List your restaurant <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </section>
    </>
  );
}
