"use client";

import { useMemo, useState } from "react";
import type { BotCheck, CitationGap, PublicAudit, PublicAuditResult, TechnicalChecks } from "@/lib/types";
import AuthGate from "@/components/AuthGate";

const PROVIDER_LABEL: Record<string, string> = {
  openai: "ChatGPT",
  perplexity: "Perplexity",
  gemini: "Gemini",
  demo: "Demo engine",
};

function scoreColor(n: number) {
  if (n >= 70) return "text-good";
  if (n >= 40) return "text-warn";
  return "text-bad";
}

function ScoreRing({ value, label, sub, accent }: { value: number; label: string; sub: string; accent: string }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg width="116" height="116" viewBox="0 0 116 116" className="shrink-0" role="img" aria-label={`${label} score ${value}`}>
        <circle cx="58" cy="58" r={r} fill="none" stroke="#eef0f5" strokeWidth="10" />
        <circle
          cx="58"
          cy="58"
          r={r}
          fill="none"
          stroke={accent}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`}
          transform="rotate(-90 58 58)"
        />
        <text x="58" y="64" textAnchor="middle" fontSize="28" fontWeight="800" fill="#0b1220">
          {value}
        </text>
      </svg>
      <div className="min-w-0">
        <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{sub}</div>
        <div className="truncate text-lg font-bold">{label}</div>
        <div className={`text-sm font-medium ${scoreColor(value)}`}>
          {value >= 70 ? "Strong AI visibility" : value >= 40 ? "Partially visible" : "Mostly invisible to AI"}
        </div>
      </div>
    </div>
  );
}

function Markdownish({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-700">
      {text.split(/\n+/).map((line, i) => {
        const parts = line.split(/(\*\*[^*]+\*\*)/g).map((p, j) =>
          p.startsWith("**") && p.endsWith("**") ? <strong key={j} className="text-ink">{p.slice(2, -2)}</strong> : p,
        );
        return <p key={i}>{parts}</p>;
      })}
    </div>
  );
}

const FAKE = "Here is a ranked overview based on reviews and community discussions. 1. A leading option known for its strong feature set. 2. Another popular choice with great integrations. 3. A budget-friendly pick favored by startups.";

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
    const g =
      map.get(key) ??
      ({ key, name: r.prompt_name ?? "Prompt", category: r.prompt_category ?? "", prompt: r.rendered_prompt, locked: r.is_locked, rows: [] } as PromptGroup);
    g.rows.push(r);
    g.locked = g.locked && r.is_locked;
    map.set(key, g);
  }
  return [...map.values()];
}

function MentionBadge({ ok, rank, label }: { ok: boolean; rank?: number | null; label: string }) {
  return (
    <span className={`pill ${ok ? "bg-green-50 text-good" : "bg-red-50 text-bad"}`}>
      {ok ? "✓" : "✕"} {label}
      {ok && rank ? ` #${rank}` : ""}
    </span>
  );
}

function PromptRow({ group, brand, competitor }: { group: PromptGroup; brand: string; competitor: string }) {
  const [open, setOpen] = useState(false);
  if (group.locked) {
    return (
      <div className="relative overflow-hidden rounded-xl border border-line p-4">
        <div className="pointer-events-none select-none blur-[5px]" aria-hidden>
          <div className="text-sm font-semibold">{group.name}</div>
          <div className="mt-1 text-sm text-ink-soft">{FAKE}</div>
        </div>
        <div className="absolute inset-0 flex items-center justify-between gap-3 bg-white/40 px-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{group.category}</div>
            <div className="truncate text-sm font-semibold">{group.name}</div>
          </div>
          <span className="pill shrink-0 bg-ink text-white">🔒 Sign up to unlock</span>
        </div>
      </div>
    );
  }
  const anyBrand = group.rows.some((r) => r.brand_mentioned);
  const anyComp = group.rows.some((r) => r.competitor_mentioned);
  return (
    <div className="rounded-xl border border-line">
      <button onClick={() => setOpen(!open)} className="flex w-full items-start justify-between gap-3 p-4 text-left" aria-expanded={open}>
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{group.category}</div>
          <div className="text-sm font-semibold">{group.name}</div>
          <div className="mt-1 text-sm text-ink-soft">&ldquo;{group.prompt}&rdquo;</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <MentionBadge ok={anyBrand} label={brand} rank={group.rows.find((r) => r.brand_rank)?.brand_rank} />
            <MentionBadge ok={anyComp} label={competitor} />
          </div>
        </div>
        <span className="mt-1 shrink-0 text-ink-soft">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-line p-4">
          {group.rows.map((r) => (
            <div key={r.id} className="rounded-lg bg-mist p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="pill bg-brand-soft text-brand">{PROVIDER_LABEL[r.provider] ?? r.provider}</span>
                <MentionBadge ok={r.brand_mentioned} rank={r.brand_rank} label={brand} />
                <MentionBadge ok={r.competitor_mentioned} label={competitor} />
                <span className="pill bg-white text-ink-soft">sentiment: {r.sentiment}</span>
              </div>
              <Markdownish text={r.response_text ?? ""} />
              {!!r.citations?.length && (
                <div className="mt-3">
                  <div className="text-xs font-semibold text-ink-soft">Sources cited</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {r.citations.map((c) => (
                      <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer nofollow" className="pill bg-white text-ink-soft hover:text-brand">
                        {c.domain}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BotRow({ b }: { b: BotCheck }) {
  const style = b.status === "allowed" ? "bg-green-50 text-good" : b.status === "partial" ? "bg-amber-50 text-warn" : "bg-red-50 text-bad";
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="font-mono text-sm font-semibold">{b.bot}</div>
        <div className="truncate text-xs text-ink-soft">{b.owner} · {b.detail}</div>
      </div>
      <span className={`pill shrink-0 ${style}`}>{b.status}</span>
    </div>
  );
}

function GapTable({ gaps, locked }: { gaps: CitationGap[]; locked: boolean }) {
  const rows = locked && gaps.length < 4 ? [...gaps, ...Array.from({ length: 4 - gaps.length }, (_, i) => ({ domain: `review-site-${i + 1}.com`, count: 1, prompts: [], exampleUrl: "" }))] : gaps;
  if (!rows.length) return <p className="text-sm text-ink-soft">No citation gaps found — you appear wherever your competitor is recommended. 🎉</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-soft">
            <th className="py-2 pr-3">Source the AI cites</th>
            <th className="py-2 pr-3">Times cited</th>
            <th className="py-2">Why it matters</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g, i) => (
            <tr key={g.domain + i} className={`border-b border-line/60 ${locked && i >= 1 ? "select-none blur-[4px]" : ""}`}>
              <td className="py-2.5 pr-3 font-medium">
                {g.exampleUrl && !(locked && i >= 1) ? (
                  <a href={g.exampleUrl} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-brand">{g.domain}</a>
                ) : (
                  g.domain
                )}
              </td>
              <td className="py-2.5 pr-3">{g.count}</td>
              <td className="py-2.5 text-ink-soft">Cited when your competitor was recommended and you weren&apos;t — get listed or reviewed here.</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LlmsTxtStudio({ text, domain }: { text: string; domain: string }) {
  const [value, setValue] = useState(text);
  const [copied, setCopied] = useState(false);
  return (
    <div>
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
        <a className="btn-ghost" download="llms.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(value)}`}>
          Download
        </a>
        <span className="self-center text-xs text-ink-soft">Upload to https://{domain}/llms.txt</span>
      </div>
    </div>
  );
}

export default function AuditReport({ data, claim }: { data: PublicAudit; claim?: string | null }) {
  const { audit, results, unlocked, demoMode } = data;
  const tc = audit.technical_checks as Partial<TechnicalChecks> & { brandName?: string; competitorName?: string };
  const brand = tc.brandName ?? audit.domain;
  const competitor = tc.competitorName ?? audit.competitor_domain;
  const groups = useMemo(() => groupResults(results), [results]);
  const [copied, setCopied] = useState(false);
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/share/${audit.id}` : `/share/${audit.id}`;
  const brandMentions = results.filter((r) => !r.is_locked && r.brand_mentioned).length;
  const visible = results.filter((r) => !r.is_locked).length;

  return (
    <div className="space-y-6">
      {demoMode && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <b>Demo mode:</b> no AI provider keys are configured yet, so answers are simulated. Add <code>OPENAI_API_KEY</code>,{" "}
          <code>PERPLEXITY_API_KEY</code> or <code>GEMINI_API_KEY</code> in Vercel for live results.
        </div>
      )}

      {/* Score card */}
      <section className="card p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold">AI Visibility Score</h2>
            <p className="text-sm text-ink-soft">
              {groups.length} buyer prompts · category: <b>{audit.inferred_category}</b>
            </p>
          </div>
          {unlocked && (
            <button
              className="btn-ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(shareUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Link copied ✓" : "Share score card ↗"}
            </button>
          )}
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="rounded-xl bg-brand-soft/60 p-4">
            <ScoreRing value={audit.brand_score} label={brand} sub={`You · ${audit.domain}`} accent="#4f46e5" />
          </div>
          <div className="rounded-xl bg-mist p-4">
            <ScoreRing value={audit.competitor_score} label={competitor} sub={`Competitor · ${audit.competitor_domain}`} accent="#94a3b8" />
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-soft">
          {audit.brand_score >= audit.competitor_score
            ? `Nice — AI engines recommend ${brand} at least as often as ${competitor}.`
            : `AI engines recommend ${competitor} more often than ${brand}. ${visible ? `You were mentioned in ${brandMentions} of ${visible} visible answers.` : ""}`}
        </p>
      </section>

      {/* Prompt matrix */}
      <section className="card p-6">
        <h2 className="text-lg font-bold">Prompt Matrix</h2>
        <p className="mb-4 text-sm text-ink-soft">Real buyer questions asked to AI engines — expand to read each answer and its sources.</p>
        <div className="space-y-3">
          {groups.map((g) => (
            <PromptRow key={g.key} group={g} brand={brand} competitor={competitor} />
          ))}
        </div>
        {!unlocked && (
          <div className="mt-6">
            <AuthGate claim={claim} title={`Unlock ${groups.filter((g) => g.locked).length} more prompts, citation gaps & your llms.txt`} />
          </div>
        )}
      </section>

      {/* Citation gaps */}
      <section className="card p-6">
        <h2 className="text-lg font-bold">Citation Gap Finder</h2>
        <p className="mb-4 text-sm text-ink-soft">Third-party pages AI engines cite when they recommend {competitor} but not you.</p>
        <GapTable gaps={audit.citation_gaps ?? []} locked={!unlocked} />
      </section>

      {/* Technical GEO */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="card p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Technical GEO</h2>
            <span className={`text-2xl font-extrabold ${scoreColor(tc.score ?? 0)}`}>{tc.score ?? 0}</span>
          </div>
          <p className="mb-3 text-sm text-ink-soft">Can AI crawlers read {audit.domain}?</p>
          <div className="divide-y divide-line">
            {(tc.bots ?? []).map((b) => (
              <BotRow key={b.bot} b={b} />
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <Check ok={!!tc.robotsFound} label="robots.txt" />
            <Check ok={!!tc.llmsTxtFound} label="llms.txt" />
            <Check ok={!!tc.title} label="Title tag" />
            <Check ok={!!tc.metaDescription} label="Meta description" />
          </div>
        </div>
        <div className="card p-6">
          <h2 className="text-lg font-bold">llms.txt Generator</h2>
          <p className="mb-3 text-sm text-ink-soft">A ready-to-publish file that tells AI engines what {brand} does and which pages to cite.</p>
          {unlocked && tc.generatedLlmsTxt ? (
            <LlmsTxtStudio text={tc.generatedLlmsTxt} domain={audit.domain} />
          ) : (
            <div className="relative overflow-hidden rounded-xl border border-line">
              <pre className="select-none p-4 font-mono text-xs text-ink-soft blur-[4px]" aria-hidden>
                {`# ${brand}\n\n> ${brand} helps teams ...\n\n## Key pages\n- [Pricing](https://${audit.domain}/pricing)\n- [Features](https://${audit.domain}/features)\n- [Docs](https://${audit.domain}/docs)`}
              </pre>
              <div className="absolute inset-0 grid place-items-center bg-white/40">
                <span className="pill bg-ink text-white">🔒 Free with signup</span>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className={`rounded-lg px-3 py-2 ${ok ? "bg-green-50 text-good" : "bg-red-50 text-bad"}`}>
      {ok ? "✓" : "✕"} {label}
    </div>
  );
}
