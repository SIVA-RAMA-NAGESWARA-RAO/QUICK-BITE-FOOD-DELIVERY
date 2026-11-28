"use client";

import { STATUS_LABEL, money, type OrderStatus, type Restaurant } from "@/lib/api";
import { Bike, Clock, Star } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const TONE: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "bg-saffron-soft text-amber-900",
  PAYMENT_FAILED: "bg-tomato-soft text-tomato-dark",
  PLACED: "bg-saffron-soft text-amber-900",
  ACCEPTED: "bg-sky-100 text-sky-900",
  REJECTED: "bg-tomato-soft text-tomato-dark",
  PREPARING: "bg-orange-100 text-orange-900",
  OUT_FOR_DELIVERY: "bg-indigo-100 text-indigo-900",
  DELIVERED: "bg-leaf-soft text-leaf",
  CANCELLED: "bg-stone-200 text-stone-700",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function VegMark({ veg }: { veg: boolean }) {
  const c = veg ? "#1f7a4d" : "#b3261e";
  return (
    <span className="inline-grid h-4 w-4 shrink-0 place-items-center rounded-[3px] border-[1.5px]" style={{ borderColor: c }} title={veg ? "Vegetarian" : "Non-vegetarian"}>
      <span className="h-2 w-2 rounded-full" style={{ background: c }} />
    </span>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />;
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="card mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center">
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden>
        <ellipse cx="32" cy="44" rx="24" ry="6" fill="#e8decd" />
        <path d="M12 38a20 20 0 0 1 40 0H12Z" fill="#fff" stroke="#1d1a16" strokeWidth="2.5" />
        <path d="M30 18h4M32 14v4" stroke="#e5421b" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <p className="font-display mt-4 text-xl font-semibold">{title}</p>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function CardSkeletons({ n = 6 }: { n?: number }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i}>
          <div className="skeleton aspect-[16/10]" />
          <div className="skeleton mt-3 h-5 w-2/3" />
          <div className="skeleton mt-2 h-4 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function RestaurantCard({ r }: { r: Restaurant }) {
  return (
    <Link href={`/restaurants/${r.id}`} className="group block rise">
      <div className="relative overflow-hidden rounded-2xl border-[1.5px] border-line bg-line">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r.imageUrl ?? ""} alt={r.name} loading="lazy" className={`aspect-[16/10] w-full object-cover transition duration-500 group-hover:scale-105 ${r.open ? "" : "grayscale"}`} />
        <span className="absolute bottom-3 left-3 rounded-lg bg-paper/95 px-2 py-1 text-xs font-bold shadow-sm">{money(r.deliveryFee)} delivery</span>
        {!r.open && <span className="absolute inset-0 grid place-items-center bg-ink/55 text-sm font-semibold tracking-wide text-paper">CLOSED RIGHT NOW</span>}
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold leading-tight group-hover:text-tomato">{r.name}</h3>
          <p className="mt-0.5 truncate text-sm text-muted">{r.cuisine} &middot; {r.city}</p>
        </div>
        <span className="flex shrink-0 items-center gap-1 rounded-lg bg-leaf px-2 py-1 text-sm font-bold text-white">{r.rating.toFixed(1)}<Star className="h-3 w-3 fill-current" /></span>
      </div>
      <p className="mt-1.5 flex items-center gap-3 text-xs font-medium text-muted">
        <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{r.avgDeliveryMinutes - 5}-{r.avgDeliveryMinutes + 5} min</span>
        <span className="flex items-center gap-1"><Bike className="h-3.5 w-3.5" />{r.open ? "Open now" : "Closed"}</span>
      </p>
    </Link>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export const FOOD_PHOTO = {
  hero: "https://images.pexels.com/photos/38631739/pexels-photo-38631739.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=900&w=1200",
  login: "https://images.pexels.com/photos/10584786/pexels-photo-10584786.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=1200&w=900",
  burger: "https://images.pexels.com/photos/5488052/pexels-photo-5488052.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=300&w=300",
  biryani: "https://images.pexels.com/photos/34484975/pexels-photo-34484975.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=300&w=300",
  pizza: "https://images.pexels.com/photos/6223172/pexels-photo-6223172.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=300&w=300",
  sushi: "https://images.pexels.com/photos/11064614/pexels-photo-11064614.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=300&w=300",
  dosa: "https://images.pexels.com/photos/20422138/pexels-photo-20422138.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=300&w=300",
  dessert: "https://images.pexels.com/photos/29517897/pexels-photo-29517897.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=300&w=300",
};
