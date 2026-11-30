"use client";

import { useMemo, useState } from "react";
import type { CitationGap, PublicAudit, PublicAuditResult, Recommendation, SiteTask, StoreChecks, TechnicalChecks } from "@/lib/types";
import AuthGate from "@/components/AuthGate";
import TaskList from "@/components/TaskList";
import { LockOverlay, PlatformBadge, PLATFORMS, Steps } from "@/components/ui";
import { AIChat, Avatar, Gauge, GradeBadge, MiniRing, grade } from "@/components/visuals";

type Tab = "overview" | "answers" | "fixes" | "health";

const CATEGORY_ICON: Record<string, string> = {
  Technical: "⚙️",
  "Product data": "🏷️",
  Content: "✍️",
  "Reviews & PR": "⭐",
  Trust: "🛡️",
};

function platformStatus(score: number, mentioned: number) {
  if (mentioned === 0) return { word: "Never mentions you", cls: "bg-rose-500/10 text-rose-300", dot: "🔴" };
  if (score >= 60) return { word: "Recommends you", cls: "bg-emerald-500/10 text-emerald-300", dot: "🟢" };
  return { word: "Sometimes", cls: "bg-amber-500/10 text-amber-200", dot: "🟡" };
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------
function insights(data: PublicAudit) {
  const { audit } = data;
  const platforms = Object.values(audit.platform_scores ?? {}).sort((a, b) => b.score - a.score);
  const out: { icon: string; text: React.ReactNode }[] = [];
  const best = platforms[0];
  const worst = platforms[platforms.length - 1];
  if (best && best.mentioned > 0) out.push({ icon: "👍", text: <><b>{best.label}</b> mentions you most — in {best.mentioned} of {best.total} answers.</> });
  if (worst && worst !== best) {
    out.push({ icon: worst.mentioned === 0 ? "🚫" : "👀", text: worst.mentioned === 0 ? <><b>{worst.label}</b> never recommends your store.</> : <><b>{worst.label}</b> rarely recommends you ({worst.mentioned}/{worst.total}).</> });
  }
  const sov = audit.share_of_voice ?? [];
  const you = sov.find((s) => s.isYou);
  const rival = sov.find((s) => !s.isYou);
  if (rival && rival.share > (you?.share ?? 0)) {
    const ratio = you?.share ? Math.round((rival.share / you.share) * 10) / 10 : null;
    out.push({ icon: "🥊", text: ratio ? <><b>{rival.name}</b> gets recommended {ratio}× more often than you.</> : <><b>{rival.name}</b> shows up in {rival.share}% of answers. You don&apos;t show up at all.</> });
  }
  const recs = audit.recommendations ?? [];
  if (data.totals.recommendations) {
    const pts = recs.reduce((s, r) => s + r.impact, 0);
    out.push({ icon: "🚀", text: <>We found <b>{data.totals.recommendations} fixes</b>{pts ? <> — the top ones alone are worth <b>+{pts} points</b></> : null}.</> });
  }
  return out.slice(0, 4);
}

function headline(score: number) {
  if (score >= 80) return "AI loves your store";
  if (score >= 65) return "AI recommends you often";
  if (score >= 50) return "You're on AI's radar — just";
  if (score >= 30) return "AI mostly recommends other stores";
  return "AI shoppers can't find you yet";
}

function Verdict({ data, onFixes }: { data: PublicAudit; onFixes: () => void }) {
  const { audit } = data;
  const tc = audit.technical_checks as TechnicalChecks;
  const g = grade(audit.brand_score);
  return (
    <section className="card-lg glow-border fade-up overflow-hidden">
      <div className="grid items-center gap-6 p-6 sm:p-8 md:grid-cols-[300px_1fr]">
        <div className="text-center">
          <Gauge value={audit.brand_score} />
          <div className="-mt-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">AI Visibility Score</div>
        </div>
        <div>
          <div className="flex items-center gap-3">
            <GradeBadge score={audit.brand_score} size={56} />
            <div>
              <div className="text-sm font-semibold" style={{ color: g.color }}>Grade {g.letter} · {g.word}</div>
              <h2 className="text-2xl font-extrabold sm:text-3xl">{headline(audit.brand_score)}</h2>
            </div>
          </div>
          <p className="mt-2 text-sm text-ink-soft">
            {tc.brandName ?? audit.domain} · {audit.inferred_category}
            {tc.store?.platform ? ` · ${tc.store.platform}` : ""}
          </p>
          <ul className="mt-4 space-y-2.5">
            {insights(data).map((i, k) => (
              <li key={k} className={`fade-up delay-${k + 1} flex items-start gap-3 rounded-xl bg-mist px-3 py-2.5 text-sm`}>
                <span className="text-lg leading-none">{i.icon}</span>
                <span>{i.text}</span>
              </li>
            ))}
          </ul>
          <button onClick={onFixes} className="btn-primary mt-5 px-5">Show me how to fix it →</button>
        </div>
      </div>
    </section>
  );
}

function PlatformCards({ data }: { data: PublicAudit }) {
  const platforms = Object.values(data.audit.platform_scores ?? {});
  return (
    <section>
      <h3 className="mb-3 text-lg font-bold">Where you show up</h3>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {platforms.map((p, i) => {
          const st = platformStatus(p.score, p.mentioned);
          return (
            <div key={p.provider} className={`card-lg fade-up delay-${i + 1} flex flex-col items-center p-4 text-center`}>
              <div className="flex items-center gap-2 self-start">
                <PlatformBadge id={p.provider} size={24} />
                <span className="text-sm font-bold">{p.label}</span>
              </div>
              <div className="my-2"><MiniRing value={p.score} color={PLATFORMS[p.provider]?.color ?? "#8b5cf6"} size={84} /></div>
              <span className={`pill px-2.5 py-1 ${st.cls}`}>{st.word}</span>
              <span className="mt-1 text-xs text-ink-soft">{p.mentioned} of {p.total} answers</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function pickExample(results: PublicAuditResult[]) {
  const open = results.filter((r) => !r.is_locked && r.response_text);
  return open.find((r) => !r.brand_mentioned && r.prompt_category === "Discovery") ?? open.find((r) => !r.brand_mentioned) ?? open[0];
}

function WhatShoppersSee({ data }: { data: PublicAudit }) {
  const tc = data.audit.technical_checks as TechnicalChecks;
  const brand = tc.brandName ?? data.audit.domain;
  const ex = pickExample(data.results);
  if (!ex) return null;
  const label = PLATFORMS[ex.provider]?.label ?? ex.provider;
  return (
    <section className="card-lg p-6">
      <h3 className="text-lg font-bold">What a shopper sees</h3>
      <p className="mb-4 text-sm text-ink-soft">
        A real question asked on {label}.{" "}
        {ex.brand_mentioned ? <span className="font-semibold text-emerald-300">You were mentioned{ex.brand_rank ? ` at #${ex.brand_rank}` : ""}. </span> : <span className="font-semibold text-rose-300">You weren&apos;t mentioned. </span>}
      </p>
      <div className="rounded-2xl bg-gradient-to-b from-white/[0.04] to-transparent p-4">
        <AIChat provider={ex.provider} question={ex.rendered_prompt} answer={ex.response_text ?? ""} brand={brand} competitor={tc.competitorName} />
      </div>
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-ink-soft">
        <span><mark className="rounded bg-violet-500/25 px-1 text-violet-200">You</mark></span>
        {tc.competitorName && <span><mark className="rounded bg-rose-500/25 px-1 text-rose-200">Top competitor</mark></span>}
      </div>
    </section>
  );
}

function Leaderboard({ data }: { data: PublicAudit }) {
  const sov = (data.audit.share_of_voice ?? []).slice(0, 6);
  const max = Math.max(1, ...sov.map((s) => s.share));
  const youRank = (data.audit.share_of_voice ?? []).findIndex((s) => s.isYou) + 1;
  return (
    <section className="card-lg p-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold">Who AI recommends instead</h3>
          <p className="text-sm text-ink-soft">How often each store comes up in AI answers.</p>
        </div>
        {youRank > 0 && <span className="pill shrink-0 bg-brand px-2.5 py-1 text-white">You&apos;re #{youRank}</span>}
      </div>
      <ol className="mt-4 space-y-3">
        {sov.map((s, i) => (
          <li key={s.name + i} className={`flex items-center gap-3 rounded-xl p-1.5 ${s.isYou ? "bg-brand-soft" : ""}`}>
            <span className="w-5 text-center text-sm font-bold text-ink-soft">{i === 0 ? "👑" : i + 1}</span>
            <Avatar name={s.name} you={s.isYou} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className={`truncate font-semibold ${s.isYou ? "text-brand" : ""}`}>{s.name}{s.isYou && <span className="ml-1.5 rounded bg-brand px-1.5 py-0.5 text-[10px] text-white">YOU</span>}</span>
                <span className="font-bold">{s.share}%</span>
              </div>
              <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-mist">
                <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${Math.max(3, (s.share / max) * 100)}%`, background: s.isYou ? "linear-gradient(90deg,#8b5cf6,#38bdf8)" : "rgba(255,255,255,0.16)" }} />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function MoveCard({ n, title, description, how, impact, effort, category }: { n: number; title: string; description: string; how: string; impact: number; effort: string; category: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card-lg flex flex-col p-5">
      <div className="flex items-center justify-between">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-xl">{CATEGORY_ICON[category] ?? "✨"}</span>
        <span className="pill bg-emerald-500/10 px-2.5 py-1 text-sm font-bold text-emerald-300">+{impact} pts</span>
      </div>
      <div className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-soft">Move {n} · {effort}</div>
      <h4 className="mt-1 font-bold leading-snug">{title}</h4>
      <p className="mt-1 line-clamp-3 text-sm text-ink-soft">{description}</p>
      {open && <div className="mt-3"><Steps text={how} /></div>}
      <button className="mt-auto pt-3 text-left text-sm font-semibold text-brand" onClick={() => setOpen(!open)}>{open ? "Hide steps" : "Show me how →"}</button>
    </div>
  );
}

function NextMoves({ data, tasks }: { data: PublicAudit; tasks?: SiteTask[] }) {
  const items = tasks
    ? tasks.filter((t) => t.status === "todo").sort((a, b) => b.impact - a.impact).slice(0, 3).map((t) => ({ ...t, how: t.how_to }))
    : (data.audit.recommendations ?? []).slice(0, 3).map((r: Recommendation) => ({ ...r, how: r.how_to }));
  if (!items.length) return null;
  return (
    <section>
      <h3 className="mb-3 text-lg font-bold">Your next 3 moves</h3>
      <div className="grid gap-3 md:grid-cols-3">
        {items.map((m, i) => (
          <MoveCard key={m.title} n={i + 1} title={m.title} description={m.description} how={m.how} impact={m.impact} effort={m.effort} category={m.category} />
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// What AI says
// ---------------------------------------------------------------------------
function groupResults(results: PublicAuditResult[]) {
  const map = new Map<string, { key: string; name: string; prompt: string; locked: boolean; rows: PublicAuditResult[] }>();
  for (const r of results) {
    const key = r.prompt_template_id ?? r.rendered_prompt;
    const g = map.get(key) ?? { key, name: r.prompt_name ?? "Question", prompt: r.rendered_prompt, locked: true, rows: [] };
    g.rows.push(r);
    g.locked = g.locked && r.is_locked;
    map.set(key, g);
  }
  return [...map.values()];
}

function Answers({ data }: { data: PublicAudit }) {
  const tc = data.audit.technical_checks as TechnicalChecks;
  const brand = tc.brandName ?? data.audit.domain;
  const groups = useMemo(() => groupResults(data.results), [data.results]);
  const [open, setOpen] = useState<string | null>(groups.find((g) => !g.locked)?.key ?? null);
  const [tab, setTab] = useState<Record<string, string>>({});
  return (
    <section className="card-lg p-6">
      <h3 className="text-lg font-bold">What AI says when shoppers ask</h3>
      <p className="mb-4 text-sm text-ink-soft">Each question was asked on every AI platform. 🟢 = recommended you, 🔴 = didn&apos;t.</p>
      <div className="space-y-2">
        {groups.map((g) => {
          if (g.locked) {
            return (
              <div key={g.key} className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-line p-4">
                <span className="text-sm font-semibold text-ink-soft">🔒 {g.name}</span>
                <span className="text-xs text-ink-soft">Free with signup</span>
              </div>
            );
          }
          const current = g.rows.find((r) => r.provider === tab[g.key]) ?? g.rows[0];
          const isOpen = open === g.key;
          return (
            <div key={g.key} className={`rounded-2xl border ${isOpen ? "border-brand/40 shadow-sm" : "border-line"}`}>
              <button className="flex w-full items-center justify-between gap-3 p-4 text-left" onClick={() => setOpen(isOpen ? null : g.key)}>
                <span className="min-w-0 text-sm font-semibold">&ldquo;{g.prompt}&rdquo;</span>
                <span className="flex shrink-0 gap-1">
                  {g.rows.map((r) => (
                    <span key={r.id} className="relative" title={`${PLATFORMS[r.provider]?.label}: ${r.brand_mentioned ? "recommended you" : "didn't mention you"}`}>
                      <PlatformBadge id={r.provider} size={24} />
                      <span className={`absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-[#0b0e1a] ${r.brand_mentioned ? "bg-emerald-500/100" : "bg-rose-500/100"}`} />
                    </span>
                  ))}
                </span>
              </button>
              {isOpen && current && (
                <div className="border-t border-line p-4">
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {g.rows.map((r) => (
                      <button key={r.id} onClick={() => setTab({ ...tab, [g.key]: r.provider })} className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${r.provider === current.provider ? "border-white bg-white text-black" : "border-line"}`}>
                        {PLATFORMS[r.provider]?.label ?? r.provider} {r.brand_mentioned ? "🟢" : "🔴"}
                      </button>
                    ))}
                  </div>
                  <AIChat provider={current.provider} question={g.prompt} answer={current.response_text ?? ""} brand={brand} competitor={tc.competitorName} maxLines={12} />
                  {!!current.citations?.length && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                      Sources:
                      {current.citations.slice(0, 6).map((c) => (
                        <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="pill bg-mist hover:text-brand">{c.domain}</a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Fix list (preview)
// ---------------------------------------------------------------------------
function FixPreview({ data, claim }: { data: PublicAudit; claim?: string | null }) {
  const recs = data.audit.recommendations ?? [];
  const hidden = data.totals.recommendations - recs.length;
  return (
    <section className="card-lg p-6">
      <h3 className="text-lg font-bold">Your fix list</h3>
      <p className="mb-4 text-sm text-ink-soft">Ranked by how much each fix should lift your score.</p>
      <div className="space-y-2">
        {recs.map((r, i) => (
          <details key={r.slug} className="group rounded-2xl border border-line p-4" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-center gap-3">
              <span className="text-xl">{CATEGORY_ICON[r.category] ?? "✨"}</span>
              <span className="flex-1 font-semibold">{r.title}</span>
              <span className="pill bg-emerald-500/10 font-bold text-emerald-300">+{r.impact}</span>
            </summary>
            <p className="mt-3 text-sm text-ink-soft">{r.description}</p>
            <div className="mt-3"><Steps text={r.how_to} /></div>
          </details>
        ))}
        {hidden > 0 && (
          <div className="relative overflow-hidden rounded-2xl border border-line p-4">
            <div className="select-none space-y-1 blur-[5px]" aria-hidden>
              <div className="font-semibold">⭐ Get featured on the review sites AI trusts +12</div>
              <div className="font-semibold">🏷️ Add review stars to your product data +10</div>
            </div>
            <LockOverlay label={`${hidden} more fixes — free`} />
          </div>
        )}
      </div>
      <div className="mt-6"><AuthGate claim={claim} title="Get your full fix list — free" subtitle="Plus every AI answer, weekly tracking and your progress score." /></div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Store health
// ---------------------------------------------------------------------------
function Health({ data }: { data: PublicAudit }) {
  const tc = data.audit.technical_checks as TechnicalChecks;
  const s = (tc.store ?? {}) as Partial<StoreChecks>;
  const groups: { title: string; icon: string; items: [string, boolean, string][] }[] = [
    { title: "Can AI read your products?", icon: "🏷️", items: [
      ["Product details", !!s.hasProductSchema, "Name, price & stock in a format AI understands"],
      ["Prices", !!s.hasOfferSchema, "AI can quote your prices"],
      ["Sitemap", !!s.hasSitemap, "AI can find all your products"],
      ["AI store summary (llms.txt)", !!tc.llmsTxtFound, "A cheat-sheet about your store for AI"],
    ] },
    { title: "Does AI trust you?", icon: "⭐", items: [
      ["Customer reviews", !!s.hasReviewsWidget, s.reviewProvider ?? "Reviews app or platform"],
      ["Review stars for AI", !!s.hasReviewSchema, "Your rating, readable by AI"],
      ["Shipping & returns", !!(s.hasShippingPage && s.hasReturnsPage), "AI checks policies before recommending"],
      ["About page", !!s.hasAboutPage, "Who you are and why you're different"],
    ] },
    { title: "Does AI know who you are?", icon: "🪪", items: [
      ["Brand details", !!s.hasOrganizationSchema, "Links your brand name to your site"],
      ["Homepage description", !!tc.metaDescription, "One line saying what you sell"],
      ["FAQ", !!s.hasFaq, "Answers AI can quote"],
      ["Sharing preview", !!s.hasOgTags, "Title & image for links"],
    ] },
  ];
  const all = groups.flatMap((g) => g.items);
  const passed = all.filter((i) => i[1]).length;
  return (
    <div className="space-y-6">
      <section className="card-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">Store health</h3>
            <p className="text-sm text-ink-soft">The basics AI shopping assistants need before they recommend a store.</p>
          </div>
          <div className="flex items-center gap-3">
            <MiniRing value={data.audit.readiness_score} color={grade(data.audit.readiness_score).color} size={64} />
            <div className="text-sm"><b>{passed}/{all.length}</b> checks passed</div>
          </div>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {groups.map((g) => (
            <div key={g.title} className="rounded-2xl bg-mist p-4">
              <div className="mb-3 font-bold">{g.icon} {g.title}</div>
              <ul className="space-y-2.5">
                {g.items.map(([label, ok, hint]) => (
                  <li key={label} className="flex items-start gap-2.5">
                    <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ${ok ? "bg-emerald-500/100" : "bg-red-400"}`}>{ok ? "✓" : "!"}</span>
                    <div><div className="text-sm font-semibold">{label}</div><div className="text-xs text-ink-soft">{hint}</div></div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-5">
          <div className="mb-2 text-sm font-bold">🤖 Can AI visit your store?</div>
          <div className="flex flex-wrap gap-2">
            {tc.bots?.map((b) => (
              <span key={b.bot} className={`pill px-3 py-1.5 ${b.status === "blocked" ? "bg-rose-500/10 text-rose-300" : b.status === "partial" ? "bg-amber-500/10 text-amber-200" : "bg-emerald-500/10 text-emerald-300"}`}>
                {b.status === "blocked" ? "⛔" : b.status === "partial" ? "⚠️" : "✅"} {b.owner}
              </span>
            ))}
          </div>
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <TrustedSites gaps={data.audit.citation_gaps ?? []} total={data.totals.gaps} locked={!data.unlocked} />
        <LlmsTxt text={tc.generatedLlmsTxt ?? ""} domain={data.audit.domain} locked={!data.unlocked} />
      </div>
    </div>
  );
}

function TrustedSites({ gaps, total, locked }: { gaps: CitationGap[]; total: number; locked: boolean }) {
  return (
    <section className="card-lg p-6">
      <h3 className="text-lg font-bold">Sites AI trusts (that don&apos;t mention you)</h3>
      <p className="mb-4 text-sm text-ink-soft">AI reads these when recommending other stores. Get featured and you get recommended.</p>
      <div className="space-y-2">
        {gaps.slice(0, 6).map((g) => (
          <details key={g.domain} className="rounded-2xl border border-line p-3">
            <summary className="flex cursor-pointer list-none items-center gap-3">
              <Avatar name={g.sourceName ?? g.domain} size={30} />
              <span className="flex-1 text-sm font-semibold">{g.sourceName ?? g.domain}</span>
              <span className="text-xs text-ink-soft">used {g.count}×</span>
            </summary>
            {g.howTo && <p className="mt-2 text-sm text-ink-soft">{g.howTo}</p>}
          </details>
        ))}
        {locked && total > gaps.length && (
          <div className="relative h-16 overflow-hidden rounded-2xl border border-line"><LockOverlay label={`${total - gaps.length} more sites`} /></div>
        )}
        {!gaps.length && <p className="text-sm text-ink-soft">None found — nice work. 🎉</p>}
      </div>
    </section>
  );
}

function LlmsTxt({ text, domain, locked }: { text: string; domain: string; locked: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="card-lg p-6">
      <h3 className="text-lg font-bold">Your AI store summary</h3>
      <p className="mb-3 text-sm text-ink-soft">We wrote an <code>llms.txt</code> file for you. Upload it to {domain}/llms.txt so AI understands your store.</p>
      {locked || !text ? (
        <div className="relative h-40 overflow-hidden rounded-2xl border border-line bg-mist"><LockOverlay /></div>
      ) : (
        <>
          <pre className="max-h-52 overflow-auto rounded-2xl border border-line bg-black/50 p-4 font-mono text-xs text-slate-200">{text}</pre>
          <div className="mt-3 flex gap-2">
            <button className="btn-primary" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied ✓" : "Copy"}</button>
            <a className="btn-ghost" download="llms.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>Download</a>
          </div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Report shell with simple tabs
// ---------------------------------------------------------------------------
export default function StoreReport({ data, claim, tasks }: { data: PublicAudit; claim?: string | null; tasks?: SiteTask[] }) {
  const [tab, setTab] = useState<Tab>("overview");
  const todo = tasks?.filter((t) => t.status === "todo").length ?? data.totals.recommendations;
  const tabs: { key: Tab; label: string; badge?: number }[] = [
    { key: "overview", label: "Overview" },
    { key: "answers", label: "What AI says" },
    { key: "fixes", label: "Fix list", badge: todo },
    { key: "health", label: "Store health" },
  ];
  const go = (t: Tab) => {
    setTab(t);
    document.getElementById("report-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-6">
      {data.demoMode && (
        <div className="rounded-2xl border border-amber-400/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <b>Preview mode:</b> AI answers are simulated until AI platform keys are connected. Store health checks are real.
        </div>
      )}
      <div id="report-tabs" className="sticky top-14 z-20 -mx-1 scroll-mt-20 overflow-x-auto px-1 py-2 backdrop-blur">
        <div className="inline-flex gap-1 rounded-2xl border border-white/10 bg-[#0b0e1a]/80 p-1 shadow-lg backdrop-blur-xl">
          {tabs.map((t) => (
            <button key={t.key} onClick={() => go(t.key)} className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition ${tab === t.key ? "bg-white text-black" : "text-ink-soft hover:text-ink"}`}>
              {t.label}
              {t.badge ? <span className={`rounded-full px-1.5 text-[11px] ${tab === t.key ? "bg-black/10" : "bg-brand-soft text-violet-300"}`}>{t.badge}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {tab === "overview" && (
        <div className="space-y-6">
          <Verdict data={data} onFixes={() => go("fixes")} />
          <PlatformCards data={data} />
          <div className="grid gap-6 lg:grid-cols-2">
            <WhatShoppersSee data={data} />
            <Leaderboard data={data} />
          </div>
          <NextMoves data={data} tasks={tasks} />
          {!data.unlocked && <div className="card-lg p-6"><AuthGate claim={claim} title="Track your store & unlock everything — free" subtitle="Full fix list, every AI answer, weekly rescans and your progress over time." /></div>}
        </div>
      )}
      {tab === "answers" && <Answers data={data} />}
      {tab === "fixes" && (tasks ? <TaskList tasks={tasks} /> : <FixPreview data={data} claim={claim} />)}
      {tab === "health" && <Health data={data} />}
    </div>
  );
}
