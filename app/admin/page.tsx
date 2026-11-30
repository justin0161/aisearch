import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enabledProviders } from "@/lib/geo/providers";
import { TABLES } from "./config";
import TableEditor from "./TableEditor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TABS = [
  { key: "stats", label: "Overview" },
  { key: "prompts", label: "Prompts" },
  { key: "rules", label: "Action rules" },
  { key: "tips", label: "Tips" },
  { key: "sources", label: "Sources" },
];

async function Stats() {
  const db = createAdminClient();
  const [users, audits, sites, done, recent] = await Promise.all([
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("audits").select("id", { count: "exact", head: true }),
    db.from("sites").select("id", { count: "exact", head: true }),
    db.from("site_tasks").select("id", { count: "exact", head: true }).eq("status", "done"),
    db.from("audits").select("domain, brand_score, readiness_score, user_id, created_at").order("created_at", { ascending: false }).limit(15),
  ]);
  const providers = enabledProviders().map((p) => p.label);
  const cards = [
    ["Signups", users.count ?? 0],
    ["Scans run", audits.count ?? 0],
    ["Stores tracked", sites.count ?? 0],
    ["Tasks completed", done.count ?? 0],
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-4">
        {cards.map(([l, n]) => (
          <div key={l} className="card p-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{l}</div>
            <div className="mt-1 text-3xl font-extrabold">{n}</div>
          </div>
        ))}
      </div>
      <div className="card p-5 text-sm">
        <b>Live AI platforms:</b>{" "}
        {providers.length ? providers.join(", ") : <span className="text-warn">none — every scan uses simulated answers. Add API keys in Vercel.</span>}
      </div>
      <div className="card overflow-x-auto p-5">
        <h3 className="mb-3 font-bold">Latest scans</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase text-ink-soft">
              <th className="py-2">Store</th><th>Visibility</th><th>Readiness</th><th>Signed up</th><th>When</th>
            </tr>
          </thead>
          <tbody>
            {(recent.data ?? []).map((a, i) => (
              <tr key={i} className="border-b border-line/60">
                <td className="py-2 font-medium">{a.domain}</td>
                <td>{a.brand_score}</td>
                <td>{a.readiness_score}</td>
                <td>{a.user_id ? "✓" : "—"}</td>
                <td className="text-ink-soft">{new Date(a.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "stats" } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!profile?.is_admin) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Admins only</h1>
        <p className="mt-2 text-ink-soft">Your account doesn&apos;t have admin access.</p>
      </main>
    );
  }

  const cfg = TABLES[tab];
  const rows = cfg
    ? (await supabase.from(cfg.table).select("*").order(cfg.orderBy, { ascending: cfg.orderBy !== "published_at" && cfg.orderBy !== "priority" })).data ?? []
    : [];

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-bold">Admin · Knowledge base</h1>
      <p className="mb-5 text-sm text-ink-soft">Everything here is live: every scan reads it straight from Supabase. Add data and the app gets smarter — no deploy needed.</p>
      <nav className="mb-6 flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin?tab=${t.key}`} className={`btn py-1.5 ${t.key === tab ? "bg-white text-black" : "border border-line bg-panel"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {cfg ? (
        <>
          <p className="mb-4 rounded-xl bg-brand-soft/60 p-3 text-sm text-ink-soft">{cfg.blurb}</p>
          <TableEditor tab={tab} cfg={cfg} rows={rows} />
        </>
      ) : (
        <Stats />
      )}
    </main>
  );
}
