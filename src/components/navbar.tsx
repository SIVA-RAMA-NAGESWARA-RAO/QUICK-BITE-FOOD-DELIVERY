"use client";

import { useAuth, useCart } from "@/components/providers";
import { LayoutDashboard, LogOut, Receipt, ShieldCheck, ShoppingBag, User as UserIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`flex items-center gap-2 ${className}`} aria-label="QuickBite home">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="15" fill="#e5421b" />
        <path d="M8 17.5c0-4.4 3.6-8 8-8s8 3.6 8 8H8Z" fill="#fffdf8" />
        <path d="M7 20h18" stroke="#fffdf8" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M10 23.5h12" stroke="#f4b73a" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span className="font-display text-[1.45rem] font-semibold leading-none tracking-tight">
        quick<span className="text-tomato">bite</span>
      </span>
    </Link>
  );
}

export function Navbar() {
  const { user, ready, signOut } = useAuth();
  const { count } = useCart();
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);

  const link = (href: string, label: string) => (
    <Link href={href} className={`rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-black/5 ${path === href || (href !== "/" && path.startsWith(href)) ? "text-tomato" : "text-ink/80"}`}>
      {label}
    </Link>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-cream/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4">
        <Logo />
        <nav className="ml-4 hidden items-center md:flex">
          {link("/restaurants", "Restaurants")}
          {user?.role === "CUSTOMER" && link("/orders", "My orders")}
          {user?.role !== "CUSTOMER" && user && link("/dashboard", "Kitchen")}
          {user?.role === "ADMIN" && link("/admin", "Admin")}
          {link("/architecture", "How it works")}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {(!user || user.role === "CUSTOMER") && (
            <Link href="/checkout" className="btn btn-ghost relative !px-3" aria-label="Cart">
              <ShoppingBag className="h-[18px] w-[18px]" />
              <span className="hidden sm:inline">Cart</span>
              {count > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-tomato px-1 text-[11px] font-bold text-white">{count}</span>}
            </Link>
          )}
          {!ready ? (
            <div className="skeleton h-10 w-24" />
          ) : user ? (
            <div className="relative">
              <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 rounded-xl border-[1.5px] border-line bg-paper py-1.5 pl-1.5 pr-3 text-sm font-semibold hover:border-ink" aria-haspopup="menu" aria-expanded={menu}>
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-xs text-paper">{user.name.slice(0, 1).toUpperCase()}</span>
                <span className="hidden max-w-28 truncate sm:block">{user.name.split(" ")[0]}</span>
              </button>
              {menu && (
                <div className="rise absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border-[1.5px] border-line bg-paper shadow-xl" onClick={() => setMenu(false)}>
                  <div className="border-b border-line px-4 py-3">
                    <p className="truncate text-sm font-semibold">{user.name}</p>
                    <p className="truncate text-xs text-muted">{user.email}</p>
                    <span className="mt-1.5 inline-block rounded-md bg-saffron-soft px-2 py-0.5 text-[11px] font-semibold tracking-wide text-ink">{user.role.replace("_", " ")}</span>
                  </div>
                  <div className="p-1.5 text-sm">
                    {user.role === "CUSTOMER" && (
                      <Link href="/orders" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-black/5"><Receipt className="h-4 w-4" /> My orders</Link>
                    )}
                    {user.role !== "CUSTOMER" && (
                      <Link href="/dashboard" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-black/5"><LayoutDashboard className="h-4 w-4" /> Kitchen dashboard</Link>
                    )}
                    {user.role === "ADMIN" && (
                      <Link href="/admin" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-black/5"><ShieldCheck className="h-4 w-4" /> Admin console</Link>
                    )}
                    <button onClick={async () => { await signOut(); router.push("/"); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-tomato-dark hover:bg-tomato-soft"><LogOut className="h-4 w-4" /> Sign out</button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost"><UserIcon className="h-4 w-4" /> Sign in</Link>
              <Link href="/register" className="btn btn-ink hidden sm:inline-flex">Sign up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line bg-ink text-paper/80">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:grid-cols-4">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2 font-display text-2xl font-semibold text-paper">quick<span className="text-saffron">bite</span></div>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-paper/60">Food from the kitchens your neighbourhood actually eats at. Built on Spring Boot microservices: separate catalogue, order and payment services behind one gateway.</p>
        </div>
        <div className="text-sm">
          <p className="mb-3 font-semibold text-paper">Explore</p>
          <ul className="space-y-2 text-paper/60">
            <li><Link href="/restaurants" className="hover:text-paper">All restaurants</Link></li>
            <li><Link href="/restaurants?cuisine=Biryani" className="hover:text-paper">Biryani</Link></li>
            <li><Link href="/restaurants?cuisine=Italian" className="hover:text-paper">Pizza &amp; pasta</Link></li>
            <li><Link href="/restaurants?cuisine=Desserts" className="hover:text-paper">Desserts</Link></li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="mb-3 font-semibold text-paper">For partners</p>
          <ul className="space-y-2 text-paper/60">
            <li><Link href="/register?role=RESTAURANT_OWNER" className="hover:text-paper">List your restaurant</Link></li>
            <li><Link href="/dashboard" className="hover:text-paper">Kitchen dashboard</Link></li>
            <li><Link href="/architecture" className="hover:text-paper">Architecture &amp; downloads</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-paper/40">QuickBite Delivery - 24SDCS03R SOA Programming &amp; Microservices</div>
    </footer>
  );
}
