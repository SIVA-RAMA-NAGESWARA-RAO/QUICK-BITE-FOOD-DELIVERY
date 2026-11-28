import { Download, FileJson, ShieldCheck } from "lucide-react";
import Link from "next/link";

const SERVICES: [string, string, string][] = [
  ["service-registry", ":8761", "Eureka. Every service registers here and the gateway asks it where instances are."],
  ["api-gateway", ":8080", "One public entry. Checks the JWT, applies role rules, rate limits, retries and trips circuit breakers."],
  ["auth-service", ":8081", "Registration, login, e-mail OTP, refresh tokens, lockout, admin user control."],
  ["restaurant-service", ":8082", "Restaurants and menus, search by dish, owner-only editing, trusted price quotes."],
  ["order-service", ":8083", "Order state machine. Calls restaurant for prices and payment for money, refunds on rejection."],
  ["payment-service", ":8084", "Idempotent charges and refunds for UPI, card, wallet and cash."],
];

const ACCOUNTS = [["Admin", "admin@quickbite.com", "Admin@123"], ["Restaurant owner", "owner@quickbite.com", "Owner@123"], ["Restaurant owner 2", "owner2@quickbite.com", "Owner@123"], ["Customer", "customer@quickbite.com", "Customer@123"]];

export default function Architecture() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <p className="text-sm font-semibold text-tomato">Under the hood</p>
      <h1 className="font-display mt-1 text-5xl font-semibold leading-tight">Six small services, one calm checkout.</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">QuickBite splits the catalogue, order lifecycle and payments into separate Spring Boot services that find each other through Eureka. This website talks to the same REST contract whether it runs on the built-in demo API or on your Spring Boot gateway.</p>

      <div className="mt-10 overflow-x-auto rounded-2xl border-[1.5px] border-ink bg-paper p-6">
        <svg viewBox="0 0 760 330" className="mx-auto w-full min-w-[640px]" role="img" aria-label="Architecture diagram">
          <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#1d1a16" /></marker></defs>
          {[[20, 130, "Web / Postman", "#fdf0cf"], [190, 130, "API Gateway :8080", "#e5421b"]].map(([x, y, t, c]) => <g key={String(t)}><rect x={Number(x)} y={Number(y)} width="140" height="60" rx="12" fill={String(c)} stroke="#1d1a16" strokeWidth="2" /><text x={Number(x) + 70} y={Number(y) + 35} textAnchor="middle" fontSize="13" fontWeight="700" fill={c === "#e5421b" ? "#fff" : "#1d1a16"}>{String(t)}</text></g>)}
          {[[400, 10, "auth-service"], [400, 90, "restaurant-service"], [400, 170, "order-service"], [400, 250, "payment-service"]].map(([x, y, t]) => <g key={String(t)}><rect x={Number(x)} y={Number(y)} width="150" height="52" rx="12" fill="#fffdf8" stroke="#1d1a16" strokeWidth="2" /><text x={Number(x) + 75} y={Number(y) + 31} textAnchor="middle" fontSize="13" fontWeight="600">{String(t)}</text></g>)}
          <rect x="610" y="120" width="130" height="80" rx="12" fill="#e1f2e8" stroke="#1d1a16" strokeWidth="2" /><text x="675" y="155" textAnchor="middle" fontSize="13" fontWeight="700">Eureka</text><text x="675" y="173" textAnchor="middle" fontSize="11">service registry</text>
          <g stroke="#1d1a16" strokeWidth="2" fill="none" markerEnd="url(#a)"><path d="M160 160H188" /><path d="M330 150C365 120 365 50 398 36" /><path d="M330 160C360 140 365 125 398 116" /><path d="M330 165C360 170 365 190 398 196" /><path d="M330 175C360 210 365 260 398 276" /><path d="M475 170V150C475 140 475 142 475 142" markerEnd="" /></g>
          <g stroke="#e5421b" strokeWidth="2.5" fill="none" strokeDasharray="6 4" markerEnd="url(#a)"><path d="M475 142V120" /><path d="M475 222V248" /></g>
          <text x="487" y="237" fontSize="11" fontWeight="600" fill="#c1330f">charge / refund</text><text x="487" y="136" fontSize="11" fontWeight="600" fill="#c1330f">price quote</text>
          <g stroke="#1f7a4d" strokeWidth="1.5" strokeDasharray="3 4" fill="none"><path d="M550 36L610 140" /><path d="M550 116L610 150" /><path d="M550 196L610 170" /><path d="M550 276L610 185" /></g>
        </svg>
      </div>

      <h2 className="font-display mt-14 text-3xl font-semibold">The services</h2>
      <div className="mt-5 divide-y divide-line rounded-2xl border-[1.5px] border-line bg-paper">
        {SERVICES.map(([n, p, d]) => <div key={n} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-4"><code className="w-44 font-mono text-sm font-bold">{n}</code><span className="w-14 text-sm font-semibold text-tomato">{p}</span><span className="min-w-60 flex-1 text-sm text-muted">{d}</span></div>)}
      </div>

      <div className="mt-14 grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl bg-ink p-7 text-paper">
          <Download className="h-7 w-7 text-saffron" />
          <h2 className="font-display mt-3 text-2xl font-semibold">Spring Boot project</h2>
          <p className="mt-2 text-sm text-paper/70">All seven Maven modules, tests, Dockerfile, docker-compose, Terraform, GitHub Actions, one-click scripts, Postman collection and this web UI. Import into STS and run.</p>
          <a href="/quickbite-microservices.zip" download className="btn btn-primary mt-5">Download quickbite-microservices.zip</a>
        </div>
        <div className="card p-7">
          <FileJson className="h-7 w-7 text-tomato" />
          <h2 className="font-display mt-3 text-2xl font-semibold">Use this UI with your gateway</h2>
          <p className="mt-2 text-sm text-muted">Start the Spring services, then run the web app with:</p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-ink p-3 text-xs text-paper"><code>NEXT_PUBLIC_API_BASE=http://localhost:8080 npm run dev</code></pre>
          <p className="mt-3 text-sm text-muted">Without the variable the site uses its built-in API and database, so it also works on its own.</p>
        </div>
      </div>

      <h2 className="font-display mt-14 flex items-center gap-2 text-3xl font-semibold"><ShieldCheck className="h-7 w-7 text-leaf" />Roles and demo accounts</h2>
      <div className="card mt-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-cream text-xs uppercase tracking-wider text-muted"><tr><th className="px-4 py-3">Role</th><th className="px-4 py-3">E-mail</th><th className="px-4 py-3">Password</th></tr></thead>
          <tbody className="divide-y divide-line">{ACCOUNTS.map(([r, e, p]) => <tr key={e}><td className="px-4 py-3 font-semibold">{r}</td><td className="px-4 py-3 font-mono text-xs">{e}</td><td className="px-4 py-3 font-mono text-xs">{p}</td></tr>)}</tbody>
        </table>
      </div>
      <ul className="mt-5 grid gap-3 text-sm text-muted sm:grid-cols-3">
        <li className="card p-4"><b className="text-ink">Customer</b><br />Browse, order, pay, cancel before acceptance, track.</li>
        <li className="card p-4"><b className="text-ink">Restaurant owner</b><br />Own restaurants and menus, accept / reject / advance orders, see insights.</li>
        <li className="card p-4"><b className="text-ink">Admin</b><br />Everything above plus user control and the payment ledger.</li>
      </ul>
      <p className="mt-8 text-sm text-muted">Test cards: <code className="rounded bg-line px-1.5">4242 4242 4242 4242</code> succeeds, <code className="rounded bg-line px-1.5">4000 0000 0000 0002</code> is declined. Promo codes: WELCOME20, LUNCH10, FEAST15. <Link href="/login" className="font-semibold text-tomato hover:underline">Try it</Link>.</p>
    </div>
  );
}
