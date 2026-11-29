"use client";

import { useMemo, useState } from "react";
import type { CitationGap, PublicAudit, PublicAuditResult, Recommendation, SiteTask, StoreChecks, TechnicalChecks } from "@/lib/types";
import AuthGate from "@/components/AuthGate";
import TaskList from "@/components/TaskList";
import { Bar, LockOverlay, Markdownish, PlatformBadge, PLATFORMS, ScoreRing, Steps, scoreTone } from "@/components/ui";

// ---------------------------------------------------------------------------
// Hero: the "wow" panel
// ---------------------------------------------------------------------------
function Hero({ data }: { data: PublicAudit }) {
  const { audit, results } = data;
  const tc = audit.technical_checks as TechnicalChecks;
  const brand = tc.brandName ?? audit.domain;
  const visible = results.filter((r) => !r.is_locked);
  const all = results.length || 1;
  const mentionedPct = Math.round((results.filter((r) => r.brand_mentioned).length / all) * 100);
  const tone = scoreTone(audit.brand_score);
  const competitor = tc.competitorName;
  const platforms = Object.values(audit.platform_scores ?? {});

  return (
    <section className="card overflow-hidden">
      <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center text-center">
          <ScoreRing value={audit.brand_score} label="AI Visibility Score" />
          <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">AI Visibility Score</div>
          <span className={`pill mt-1 ${tone.text} bg-mist`}>{tone.label} visibility</span>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="pill bg-brand-soft text-brand">{audit.inferred_category}</span>
            {tc.store?.platform && <span className="pill bg-mist text-ink-soft">{tc.store.platform} store</span>}
            <span className="pill bg-mist text-ink-soft">{platforms.length} AI platforms · {data.totals.prompts} buyer questions</span>
          </div>
          <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            AI recommends <span className="text-brand">{brand}</span> in {mentionedPct}% of shopping answers
          </h2>
          <p className="mt-2 text-ink-soft">
            {competitor
              ? audit.brand_score >= audit.competitor_score
                ? `You're ahead of ${competitor} (${audit.competitor_score}/100). Keep the lead by working through your action plan.`
                : `${competitor} scores ${audit.competitor_score}/100 — AI recommends them more often than you. Your action plan shows how to close the gap.`
              : "We couldn't identify a clear competitor in AI answers yet."}
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <Metric label="AI Readiness" value={`${audit.readiness_score}/100`} hint="Can AI read & trust your store?" />
            <Metric label="Answers mentioning you" value={`${results.filter((r) => r.brand_mentioned).length}/${results.length}`} hint={`${visible.length} shown below`} />
            <Metric label="Fixes found" value={String(data.totals.recommendations)} hint="Ranked by impact" />
          </div>
        </div>
      </div>
      <div className="grid border-t border-line sm:grid-cols-2 lg:grid-cols-4">
        {platforms.map((p) => (
          <div key={p.provider} className="flex items-center gap-3 border-b border-line p-4 sm:border-r last:border-r-0">
            <PlatformBadge id={p.provider} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{p.label}</span>
                <span className={`text-lg font-extrabold ${scoreTone(p.score).text}`}>{p.score}</span>
              </div>
              <Bar value={p.score} color={PLATFORMS[p.provider]?.color} />
              <div className="mt-1 text-xs text-ink-soft">Mentioned in {p.mentioned}/{p.total} answers</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl bg-mist p-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</div>
      <div className="text-xl font-extrabold">{value}</div>
      <div className="text-xs text-ink-soft">{hint}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Share of voice
// ---------------------------------------------------------------------------
function ShareOfVoice({ data }: { data: PublicAudit }) {
  const sov = data.audit.share_of_voice ?? [];
  const max = Math.max(1, ...sov.map((s) => s.share));
  const youRank = sov.findIndex((s) => s.isYou) + 1;
  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Who AI recommends in your category</h2>
          <p className="text-sm text-ink-soft">Share of voice across every AI answer — your real competition in AI search.</p>
        </div>
        {youRank > 0 && <span className="pill bg-brand-soft text-brand">You rank #{youRank}</span>}
      </div>
      <div className="mt-4 space-y-2.5">
        {sov.slice(0, 8).map((s, i) => (
          <div key={s.name + i} className={`grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-1.5 ${s.isYou ? "bg-brand-soft/70" : ""}`}>
            <span className="text-sm font-bold text-ink-soft">{i + 1}</span>
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className={`truncate ${s.isYou ? "font-bold text-brand" : "font-medium"}`}>{s.name}{s.isYou ? " (you)" : ""}</span>
                <span className="shrink-0 text-xs text-ink-soft">{s.avgRank ? `avg #${s.avgRank}` : "—"}</span>
              </div>
              <Bar value={(s.share / max) * 100} color={s.isYou ? "#4f46e5" : "#94a3b8"} />
            </div>
            <span className="w-12 text-right text-sm font-bold">{s.share}%</span>
          </div>
        ))}
        {!sov.length && <p className="text-sm text-ink-soft">Not enough ranked answers yet.</p>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Recommendations (preview, before signup)
// ---------------------------------------------------------------------------
function RecommendationPreview({ recs, total, claim }: { recs: Recommendation[]; total: number; claim?: string | null }) {
  const [open, setOpen] = useState<string | null>(recs[0]?.slug ?? null);
  return (
    <section className="card p-6">
      <h2 className="text-lg font-bold">Your quick wins</h2>
      <p className="mb-4 text-sm text-ink-soft">The highest-impact fixes to get recommended more by AI shopping assistants.</p>
      <div className="space-y-2.5">
        {recs.map((r) => (
          <div key={r.slug} className="rounded-xl border border-line">
            <button className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setOpen(open === r.slug ? null : r.slug)}>
              <span className="pill shrink-0 bg-green-50 font-bold text-good">+{r.impact} pts</span>
              <span className="min-w-0 flex-1 font-semibold">{r.title}</span>
              <span className="hidden text-xs text-ink-soft sm:inline">{r.effort}</span>
            </button>
            {open === r.slug && (
              <div className="space-y-3 border-t border-line p-4">
                <p className="text-sm text-ink-soft">{r.description}</p>
                <Steps text={r.how_to} />
              </div>
            )}
          </div>
        ))}
        {total > recs.length && (
          <div className="relative overflow-hidden rounded-xl border border-line p-4">
            <div className="select-none blur-[5px]" aria-hidden>
              {Array.from({ length: Math.min(3, total - recs.length) }).map((_, i) => (
                <div key={i} className="py-1 font-semibold">+8 pts Get featured on the review sites AI trusts most</div>
              ))}
            </div>
            <LockOverlay label={`${total - recs.length} more fixes — free with signup`} />
          </div>
        )}
      </div>
      <div className="mt-6">
        <AuthGate
          claim={claim}
          title="Unlock your full action plan — free"
          subtitle="All fixes, every AI answer, citation gaps, your llms.txt, and weekly tracking of your score."
        />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Prompt matrix
// ---------------------------------------------------------------------------
interface PromptGroup {
  key: string;
  name: string;
  category: string;
  prompt: string;
  locked: boolean;
  rows: PublicAuditResult[];
}

function groupResults(results: PublicAuditResult[]): PromptGroup[] {
  const map = new Map<string, PromptGroup>();
  for (const r of results) {
    const key = r.prompt_template_id ?? r.rendered_prompt;
    const g = map.get(key) ?? { key, name: r.prompt_name ?? "Prompt", category: r.prompt_category ?? "", prompt: r.rendered_prompt, locked: true, rows: [] };
    g.rows.push(r);
    g.locked = g.locked && r.is_locked;
    map.set(key, g);
  }
  return [...map.values()];
}

function PromptRow({ group, brand }: { group: PromptGroup; brand: string }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(group.rows[0]?.provider);
  if (group.locked) {
    return (
      <div className="relative overflow-hidden rounded-xl border border-line p-4">
        <div className="select-none blur-[5px]" aria-hidden>
          <div className="text-sm font-semibold">{group.name}</div>
          <div className="mt-1 text-sm text-ink-soft">Which online store would you recommend for this? 1. A leading store known for…</div>
        </div>
        <div className="absolute inset-0 flex items-center justify-between gap-3 bg-white/40 px-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{group.category}</div>
            <div className="truncate text-sm font-semibold">{group.name}</div>
          </div>
          <span className="pill shrink-0 bg-ink text-white">🔒 Free with signup</span>
        </div>
      </div>
    );
  }
  const current = group.rows.find((r) => r.provider === tab) ?? group.rows[0];
  return (
    <div className="rounded-xl border border-line">
      <button onClick={() => setOpen(!open)} className="flex w-full items-start justify-between gap-3 p-4 text-left" aria-expanded={open}>
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{group.category}</div>
          <div className="text-sm font-semibold">{group.name}</div>
          <div className="mt-1 text-sm text-ink-soft">&ldquo;{group.prompt}&rdquo;</div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {group.rows.map((r) => (
            <span
              key={r.id}
              title={`${PLATFORMS[r.provider]?.label ?? r.provider}: ${r.brand_mentioned ? `mentions ${brand}${r.brand_rank ? ` at #${r.brand_rank}` : ""}` : `doesn't mention ${brand}`}`}
              className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${r.brand_mentioned ? "bg-green-100 text-good" : "bg-red-50 text-bad"}`}
            >
              {r.brand_mentioned ? (r.brand_rank ? `#${r.brand_rank}` : "✓") : "✕"}
            </span>
          ))}
        </div>
      </button>
      {open && current && (
        <div className="border-t border-line p-4">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {group.rows.map((r) => (
              <button
                key={r.id}
                onClick={() => setTab(r.provider)}
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold ${r.provider === current.provider ? "border-brand bg-brand-soft text-brand" : "border-line"}`}
              >
                <PlatformBadge id={r.provider} size={16} />
                {PLATFORMS[r.provider]?.label ?? r.provider}
              </button>
            ))}
          </div>
          <div className="rounded-lg bg-mist p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              <span className={`pill ${current.brand_mentioned ? "bg-green-50 text-good" : "bg-red-50 text-bad"}`}>
                {current.brand_mentioned ? `✓ ${brand}${current.brand_rank ? ` #${current.brand_rank}` : ""}` : `✕ ${brand} not mentioned`}
              </span>
              <span className="pill bg-white text-ink-soft">sentiment: {current.sentiment}</span>
              {current.is_simulated && <span className="pill bg-amber-50 text-warn">simulated</span>}
            </div>
            <Markdownish text={current.response_text ?? ""} />
            {!!current.citations?.length && (
              <div className="mt-3">
                <div className="text-xs font-semibold text-ink-soft">Sources this answer used</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {current.citations.map((c) => (
                    <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="pill bg-white text-ink-soft hover:text-brand">
                      {c.domain}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Citation gaps
// ---------------------------------------------------------------------------
function Gaps({ gaps, total, locked }: { gaps: CitationGap[]; total: number; locked: boolean }) {
  return (
    <section className="card p-6">
      <h2 className="text-lg font-bold">Citation Gap Finder</h2>
      <p className="mb-4 text-sm text-ink-soft">Sites AI engines read when recommending other stores — but which never mention you. Get featured here.</p>
      <div className="space-y-2.5">
        {gaps.map((g) => (
          <div key={g.domain} className="rounded-xl border border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold">{g.sourceName ?? g.domain}</span>
                {g.sourceType && <span className="pill bg-mist text-ink-soft">{g.sourceType}</span>}
              </div>
              <span className="pill bg-red-50 text-bad">cited {g.count}× for others</span>
            </div>
            {g.howTo && <p className="mt-2 text-sm text-ink-soft"><b className="text-ink">How to get listed:</b> {g.howTo}</p>}
            {g.exampleUrl && (
              <a href={g.exampleUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 block truncate text-xs text-brand hover:underline">
                {g.exampleUrl}
              </a>
            )}
          </div>
        ))}
        {locked && total > gaps.length && (
          <div className="relative overflow-hidden rounded-xl border border-line p-4">
            <div className="select-none blur-[5px]" aria-hidden>
              <div className="font-semibold">reddit.com · cited 4× for others</div>
              <div className="font-semibold">trustpilot.com · cited 3× for others</div>
            </div>
            <LockOverlay label={`${total - gaps.length} more gaps`} />
          </div>
        )}
        {!gaps.length && <p className="text-sm text-ink-soft">No citation gaps — AI mentions you wherever it cites sources for competitors. 🎉</p>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Store checks
// ---------------------------------------------------------------------------
function StoreChecklist({ tc }: { tc: TechnicalChecks }) {
  const s = (tc.store ?? {}) as Partial<StoreChecks>;
  const items: [string, boolean, string][] = [
    ["Product structured data", !!s.hasProductSchema, "Lets AI read product name, price & stock"],
    ["Price & availability (Offer)", !!s.hasOfferSchema, "AI can quote your prices"],
    ["Review stars in data", !!s.hasReviewSchema, "AggregateRating schema"],
    ["Reviews platform", !!s.hasReviewsWidget, s.reviewProvider ?? "Trustpilot, Judge.me, Yotpo…"],
    ["Organization data", !!s.hasOrganizationSchema, "Connects brand name to your site"],
    ["llms.txt", !!tc.llmsTxtFound, "AI-friendly store summary"],
    ["Sitemap", !!s.hasSitemap, "Helps crawlers find products"],
    ["Shipping & returns pages", !!(s.hasShippingPage && s.hasReturnsPage), "AI checks policies before recommending"],
    ["FAQ", !!s.hasFaq, "Quotable answers to buyer questions"],
    ["About page", !!s.hasAboutPage, "Your brand story"],
    ["Meta description", !!tc.metaDescription, "One-line summary of what you sell"],
    ["Social sharing tags", !!s.hasOgTags, "Open Graph title & image"],
  ];
  const passed = items.filter((i) => i[1]).length;
  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">AI Readiness checklist</h2>
          <p className="text-sm text-ink-soft">Can AI shopping assistants read, understand and trust your store?</p>
        </div>
        <span className={`text-2xl font-extrabold ${scoreTone(tc.score).text}`}>{passed}/{items.length}</span>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {items.map(([label, ok, hint]) => (
          <div key={label} className="flex items-start gap-2.5 rounded-lg border border-line p-3">
            <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold ${ok ? "bg-green-100 text-good" : "bg-red-100 text-bad"}`}>{ok ? "✓" : "✕"}</span>
            <div className="min-w-0">
              <div className="text-sm font-semibold">{label}</div>
              <div className="truncate text-xs text-ink-soft">{hint}</div>
            </div>
          </div>
        ))}
      </div>
      <h3 className="mb-2 mt-6 text-sm font-bold">AI crawler access</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {tc.bots?.map((b) => (
          <div key={b.bot} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3">
            <div className="min-w-0">
              <div className="font-mono text-sm font-semibold">{b.bot}</div>
              <div className="truncate text-xs text-ink-soft">{b.owner}</div>
            </div>
            <span className={`pill shrink-0 ${b.status === "allowed" ? "bg-green-50 text-good" : b.status === "partial" ? "bg-amber-50 text-warn" : "bg-red-50 text-bad"}`}>{b.status}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function LlmsTxt({ text, domain, locked }: { text: string; domain: string; locked: boolean }) {
  const [value, setValue] = useState(text);
  const [copied, setCopied] = useState(false);
  return (
    <section className="card p-6">
      <h2 className="text-lg font-bold">Your llms.txt — ready to publish</h2>
      <p className="mb-3 text-sm text-ink-soft">A plain-English summary of your store for AI engines. Upload it to https://{domain}/llms.txt.</p>
      {locked || !text ? (
        <div className="relative overflow-hidden rounded-xl border border-line">
          <pre className="select-none p-4 font-mono text-xs text-ink-soft blur-[4px]" aria-hidden>{`# Your Store\n\n> Handmade goods shipped worldwide…\n\n## Shop\n- [Best sellers](https://${domain}/collections/best-sellers)\n- [New in](https://${domain}/collections/new)`}</pre>
          <LockOverlay />
        </div>
      ) : (
        <>
          <textarea value={value} onChange={(e) => setValue(e.target.value)} rows={12} className="input font-mono text-xs" aria-label="llms.txt contents" />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className="btn-primary"
              onClick={async () => {
                await navigator.clipboard.writeText(value);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Copied ✓" : "Copy llms.txt"}
            </button>
            <a className="btn-ghost" download="llms.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(value)}`}>Download</a>
          </div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
export default function StoreReport({ data, claim, tasks }: { data: PublicAudit; claim?: string | null; tasks?: SiteTask[] }) {
  const { audit, results, unlocked, demoMode } = data;
  const tc = audit.technical_checks as TechnicalChecks;
  const brand = tc.brandName ?? audit.domain;
  const groups = useMemo(() => groupResults(results), [results]);

  return (
    <div className="space-y-6">
      {demoMode && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <b>Demo data:</b> AI platform keys aren&apos;t connected yet, so the AI answers below are simulated. Store checks are real.
        </div>
      )}
      <Hero data={data} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ShareOfVoice data={data} />
        {tasks ? <TaskList tasks={tasks} compact /> : <RecommendationPreview recs={audit.recommendations ?? []} total={data.totals.recommendations} claim={claim} />}
      </div>
      <section className="card p-6">
        <h2 className="text-lg font-bold">What AI says when shoppers ask</h2>
        <p className="mb-4 text-sm text-ink-soft">Real buyer questions asked on each AI platform. Green = you were recommended (with rank).</p>
        <div className="space-y-2.5">
          {groups.map((g) => (
            <PromptRow key={g.key} group={g} brand={brand} />
          ))}
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Gaps gaps={audit.citation_gaps ?? []} total={data.totals.gaps} locked={!unlocked} />
        <StoreChecklist tc={tc} />
      </div>
      <LlmsTxt text={tc.generatedLlmsTxt ?? ""} domain={audit.domain} locked={!unlocked} />
    </div>
  );
}
