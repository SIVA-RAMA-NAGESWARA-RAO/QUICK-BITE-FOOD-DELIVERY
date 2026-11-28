"use client";

import { useAuth, useToast } from "@/components/providers";
import { Field, Spinner } from "@/components/ui";
import { ApiFail, type Role } from "@/lib/api";
import { ChefHat, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

function RegisterForm() {
  const { signUp } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const initial = useSearchParams().get("role") === "RESTAURANT_OWNER" ? "RESTAURANT_OWNER" : "CUSTOMER";
  const [role, setRole] = useState<Role>(initial);
  const [f, setF] = useState({ name: "", email: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const strength = [/.{8,}/, /[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(f.password)).length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await signUp({ ...f, phone: f.phone || undefined, role });
      toast("Account created. Welcome to QuickBite!");
      router.push(role === "RESTAURANT_OWNER" ? "/dashboard" : "/restaurants");
    } catch (err) {
      setError(err instanceof ApiFail ? err.full : "Could not create the account");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="font-display text-4xl font-semibold">Create your account</h1>
      <p className="mt-1.5 text-muted">Takes less than a minute.</p>

      <div className="mt-7 grid grid-cols-2 gap-3">
        {([["CUSTOMER", "I want to order", "Browse, order and track food", ShoppingBag], ["RESTAURANT_OWNER", "I run a restaurant", "Manage menu and incoming orders", ChefHat]] as const).map(([r, t, d, Icon]) => (
          <button key={r} type="button" onClick={() => setRole(r)} className={`rounded-2xl border-[1.5px] p-4 text-left transition ${role === r ? "border-ink bg-paper shadow-[3px_3px_0_var(--color-ink)]" : "border-line hover:border-ink/50"}`}>
            <Icon className={`h-6 w-6 ${role === r ? "text-tomato" : "text-muted"}`} />
            <p className="mt-2 font-bold">{t}</p>
            <p className="text-xs text-muted">{d}</p>
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="Full name"><input className="input" required minLength={2} maxLength={100} value={f.name} onChange={set("name")} autoComplete="name" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="E-mail"><input className="input" type="email" required value={f.email} onChange={set("email")} autoComplete="email" /></Field>
          <Field label="Phone (optional)"><input className="input" type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" placeholder="+91 98765 43210" /></Field>
        </div>
        <Field label="Password" hint="8+ characters with at least one letter and one number">
          <input className="input" type="password" required minLength={8} value={f.password} onChange={set("password")} autoComplete="new-password" />
          <div className="mt-2 flex gap-1">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${i < strength ? (strength < 3 ? "bg-tomato" : strength < 5 ? "bg-saffron" : "bg-leaf") : "bg-line"}`} />)}</div>
        </Field>
        {error && <p role="alert" className="rounded-lg bg-tomato-soft px-3 py-2 text-sm font-medium text-tomato-dark">{error}</p>}
        <button className="btn btn-primary w-full !py-3" disabled={busy}>{busy && <Spinner />}Create account</button>
      </form>
      <p className="mt-5 text-center text-sm text-muted">Already have an account? <Link href="/login" className="font-semibold text-tomato hover:underline">Sign in</Link></p>
    </div>
  );
}

export default function RegisterPage() {
  return <Suspense><RegisterForm /></Suspense>;
}
