"use client";

import { Logo } from "@/components/navbar";
import { useAuth, useToast } from "@/components/providers";
import { FOOD_PHOTO, Field, Spinner } from "@/components/ui";
import { ApiFail, api, type User } from "@/lib/api";
import { KeyRound, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

const DEMO = [
  { label: "Customer", email: "customer@quickbite.com", password: "Customer@123" },
  { label: "Restaurant owner", email: "owner@quickbite.com", password: "Owner@123" },
  { label: "Admin", email: "admin@quickbite.com", password: "Admin@123" },
];

const home = (u: User) => (u.role === "ADMIN" ? "/admin" : u.role === "RESTAURANT_OWNER" ? "/dashboard" : "/restaurants");

function LoginForm() {
  const { signIn, signInOtp } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [mode, setMode] = useState<"password" | "otp" | "reset">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await fn(); } catch (e) { setError(e instanceof ApiFail ? e.full : "Something went wrong"); } finally { setBusy(false); }
  };
  const done = (u: User) => { toast(`Welcome back, ${u.name.split(" ")[0]}`); router.push(next ?? home(u)); };

  const requestOtp = () => run(async () => {
    const r = await api<{ message: string; devOtp: string | null }>("/auth/otp/request", { method: "POST", auth: false, body: { email, purpose: mode === "reset" ? "RESET" : "LOGIN" } });
    setOtpSent(true);
    setDevOtp(r.devOtp);
    toast("OTP sent. It is valid for 5 minutes.", "info");
  });

  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-2">
      <div className="relative hidden lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={FOOD_PHOTO.login} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-ink/45" />
        <div className="absolute bottom-12 left-12 right-12 text-paper">
          <p className="font-display text-4xl font-semibold leading-tight">&ldquo;The biryani was still hot when it reached the third floor.&rdquo;</p>
          <p className="mt-3 text-sm text-paper/75">Priya S., orders every Friday</p>
        </div>
      </div>

      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <Logo className="mb-8 lg:hidden" />
          <h1 className="font-display text-4xl font-semibold">{mode === "reset" ? "Reset password" : "Welcome back"}</h1>
          <p className="mt-1.5 text-sm text-muted">{mode === "reset" ? "We will send a one-time code to your e-mail." : "Sign in to order, track and manage."}</p>

          {mode !== "reset" && (
            <div className="mt-6 grid grid-cols-2 rounded-xl border-[1.5px] border-line bg-paper p-1 text-sm font-semibold">
              {([["password", "Password", KeyRound], ["otp", "Email OTP", Mail]] as const).map(([m, label, Icon]) => (
                <button key={m} onClick={() => { setMode(m); setError(""); setOtpSent(false); }} className={`flex items-center justify-center gap-2 rounded-lg py-2 ${mode === m ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}><Icon className="h-4 w-4" />{label}</button>
              ))}
            </div>
          )}

          <form className="mt-6 space-y-4" onSubmit={(e) => {
            e.preventDefault();
            if (mode === "password") run(async () => done(await signIn(email, password)));
            else if (mode === "otp") otpSent ? run(async () => done(await signInOtp(email, otp))) : requestOtp();
            else if (!otpSent) requestOtp();
            else run(async () => {
              await api("/auth/password/reset", { method: "POST", auth: false, body: { email, otp, newPassword } });
              toast("Password updated. Sign in with the new one.");
              setMode("password"); setOtpSent(false); setPassword(""); setOtp("");
            });
          }}>
            <Field label="E-mail"><input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></Field>
            {mode === "password" && <Field label="Password"><input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
            {mode !== "password" && otpSent && (
              <>
                <Field label="6 digit code" hint={devOtp ? `Demo mode: your code is ${devOtp} (a real deployment sends it by SMS or e-mail).` : "Check your inbox."}>
                  <input className="input text-center font-mono text-xl tracking-[0.5em]" inputMode="numeric" maxLength={6} required value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="------" autoFocus />
                </Field>
                {devOtp && <button type="button" onClick={() => setOtp(devOtp)} className="text-xs font-semibold text-tomato hover:underline">Fill it in for me</button>}
              </>
            )}
            {mode === "reset" && otpSent && <Field label="New password" hint="8+ characters with a letter and a number"><input className="input" type="password" required minLength={8} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></Field>}
            {error && <p role="alert" className="rounded-lg bg-tomato-soft px-3 py-2 text-sm font-medium text-tomato-dark">{error}</p>}
            <button className="btn btn-primary w-full !py-3" disabled={busy}>
              {busy && <Spinner />}
              {mode === "password" ? "Sign in" : mode === "otp" ? (otpSent ? "Verify and sign in" : "Send me a code") : otpSent ? "Set new password" : "Send reset code"}
            </button>
          </form>

          <div className="mt-4 flex justify-between text-sm">
            {mode === "reset" ? <button className="font-semibold text-tomato hover:underline" onClick={() => { setMode("password"); setOtpSent(false); setError(""); }}>Back to sign in</button> : <button className="font-semibold text-muted hover:text-ink" onClick={() => { setMode("reset"); setOtpSent(false); setError(""); }}>Forgot password?</button>}
            <Link href="/register" className="font-semibold text-tomato hover:underline">Create account</Link>
          </div>

          <div className="mt-8 rounded-xl border border-dashed border-line p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Demo accounts</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {DEMO.map((d) => <button key={d.label} type="button" onClick={() => { setMode("password"); setEmail(d.email); setPassword(d.password); setError(""); }} className="rounded-lg border-[1.5px] border-line bg-paper px-3 py-1.5 text-xs font-semibold hover:border-ink">{d.label}</button>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
