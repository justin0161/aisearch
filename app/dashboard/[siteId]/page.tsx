import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getPublicAudit } from "@/lib/geo/audit";
import StoreReport from "@/components/StoreReport";
import { RescanButton, SiteSettings, SiteSwitcher } from "@/components/SiteControls";
import type { SiteTask } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function Trend({ points }: { points: { brand_score: number; readiness_score: number; created_at: string }[] }) {
  const pts = [...points].reverse().slice(-12);
  const w = 560;
  const h = 150;
  const pad = 24;
  const x = (i: number) => (pts.length <= 1 ? w / 2 : pad + (i * (w - pad * 2)) / (pts.length - 1));
  const y = (v: number) => h - pad - (v / 100) * (h - pad * 2);
  const line = (key: "brand_score" | "readiness_score") => pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p[key])}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label="Score history">
      {[0, 50, 100].map((g) => (
        <g key={g}>
          <line x1={pad} x2={w - pad} y1={y(g)} y2={y(g)} stroke="rgba(255,255,255,0.08)" />
          <text x={4} y={y(g) + 4} fontSize="10" fill="#94a3b8">{g}</text>
        </g>
      ))}
      <path d={line("readiness_score")} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeDasharray="5 4" />
      <path d={line("brand_score")} fill="none" stroke="#8b5cf6" strokeWidth="3" />
      {pts.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.brand_score)} r="4" fill="#8b5cf6">
          <title>{`${new Date(p.created_at).toLocaleDateString()}: ${p.brand_score}`}</title>
        </circle>
      ))}
    </svg>
  );
}

export default async function SitePage({ params, searchParams }: { params: Promise<{ siteId: string }>; searchParams: Promise<{ welcome?: string }> }) {
  const { siteId } = await params;
  const { welcome } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: site }, { data: sites }, { data: history }, { data: tasks }, { data: tips }, { data: profile }] = await Promise.all([
    supabase.from("sites").select("*").eq("id", siteId).maybeSingle(),
    supabase.from("sites").select("id, domain").order("created_at"),
    supabase.from("audits").select("id, brand_score, readiness_score, created_at").eq("site_id", siteId).order("created_at", { ascending: false }).limit(24),
    supabase.from("site_tasks").select("*").eq("site_id", siteId).order("impact", { ascending: false }),
    supabase.from("tips").select("*").eq("is_active", true).order("published_at", { ascending: false }).limit(2),
    supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
  ]);
  if (!site) notFound();

  const latest = history?.[0];
  const prev = history?.[1];
  const data = latest ? await getPublicAudit(latest.id, { userId: user.id }) : null;
  const delta = latest && prev ? latest.brand_score - prev.brand_score : null;
  const doneCount = (tasks ?? []).filter((t) => t.status === "done").length;
  const nextScan = site.last_scanned_at ? new Date(new Date(site.last_scanned_at).getTime() + 7 * 86400000) : null;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      {welcome && (
        <div className="rounded-2xl bg-gradient-to-r from-brand to-violet-500 p-5 text-white shadow-lg">
          <div className="text-lg font-bold">🎉 {site.domain} is now being tracked</div>
          <p className="text-sm opacity-90">Your full report and action plan are unlocked. We&apos;ll rescan every week — tick off fixes as you go and watch your score climb.</p>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <SiteSwitcher sites={sites ?? []} current={site.id} />
          <p className="mt-2 text-sm text-ink-soft">
            Last scan {site.last_scanned_at ? new Date(site.last_scanned_at).toLocaleString() : "—"}
            {nextScan && <> · next automatic scan {nextScan.toLocaleDateString()}</>}
          </p>
        </div>
        <div className="flex items-start gap-2">
          {profile?.is_admin && <Link href="/admin" className="btn-ghost">⚙ Admin</Link>}
          <RescanButton siteId={site.id} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="card-lg p-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">Your score over time</h2>
              <p className="text-sm text-ink-soft">
                <span className="font-semibold text-brand">━ AI visibility</span> · <span className="font-semibold text-sky-300">┅ Store health</span> · {history?.length ?? 0} scans
              </p>
            </div>
            <div className="text-right">
              <div className="text-3xl font-extrabold">{latest?.brand_score ?? "—"}</div>
              {delta !== null && (
                <div className={`text-sm font-bold ${delta > 0 ? "text-good" : delta < 0 ? "text-bad" : "text-ink-soft"}`}>
                  {delta > 0 ? `▲ +${delta}` : delta < 0 ? `▼ ${delta}` : "no change"} since last scan
                </div>
              )}
            </div>
          </div>
          <div className="mt-4">
            {(history?.length ?? 0) > 1 ? (
              <Trend points={history ?? []} />
            ) : (
              <p className="rounded-xl bg-mist p-4 text-sm text-ink-soft">Your trend line appears after your next scan. Complete a few fixes, then rescan to see the impact.</p>
            )}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-mist p-3"><div className="text-xl font-extrabold">{latest?.readiness_score ?? "—"}</div><div className="text-xs text-ink-soft">Store health</div></div>
            <div className="rounded-xl bg-mist p-3"><div className="text-xl font-extrabold">{doneCount}</div><div className="text-xs text-ink-soft">Fixes completed</div></div>
            <div className="rounded-xl bg-mist p-3"><div className="text-xl font-extrabold">{(tasks ?? []).filter((t) => t.status === "todo").length}</div><div className="text-xs text-ink-soft">Fixes to do</div></div>
          </div>
        </section>

        <section className="card-lg p-6">
          <h2 className="text-lg font-bold">💡 Tips for this week</h2>
          <div className="mt-3 space-y-3">
            {(tips ?? []).map((t) => (
              <div key={t.id} className="rounded-xl bg-mist p-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{t.title}</span>
                  {t.platform && <span className="pill bg-panel text-ink-soft">{t.platform}</span>}
                </div>
                <p className="mt-1 text-sm text-ink-soft">{t.body}</p>
                {t.link_url && <a href={t.link_url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand">Learn more →</a>}
              </div>
            ))}
            {!tips?.length && <p className="text-sm text-ink-soft">New tips appear here as AI search evolves.</p>}
          </div>
        </section>
      </div>

      <SiteSettings siteId={site.id} category={site.category ?? ""} competitors={site.competitors ?? []} />

      {data ? (
        <>
          <StoreReport data={data} tasks={(tasks ?? []) as SiteTask[]} />
        </>
      ) : (
        <div className="card-lg p-8 text-center text-ink-soft">No scans yet — hit “Rescan now”.</div>
      )}
    </main>
  );
}
