import type { Citation, CitationGap } from "@/lib/types";
import { sameSite } from "@/lib/geo/domain";

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function nameVariants(name: string, domain: string): RegExp[] {
  const root = domain.split(".")[0];
  const variants = new Set([name, domain, root, name.replace(/\s+/g, "")]);
  return [...variants]
    .filter((v) => v.length >= 3)
    .map((v) => new RegExp(`(^|[^a-z0-9])${escapeRe(v)}([^a-z0-9]|$)`, "i"));
}

export function mentions(text: string, name: string, domain: string): boolean {
  return nameVariants(name, domain).some((re) => re.test(text));
}

/** Position (1-based) of the first ranked list item that mentions the entity. */
export function rankIn(text: string, name: string, domain: string): number | null {
  const items = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^(\d+[.)]|[-*•])\s+/.test(l));
  const res = nameVariants(name, domain);
  const idx = items.findIndex((line) => res.some((re) => re.test(line)));
  return idx === -1 ? null : idx + 1;
}

const POSITIVE = /\b(best|top|leading|excellent|great|recommend|popular|strong|reliable|trusted|loved|solid|standout|ideal)\b/i;
const NEGATIVE = /\b(expensive|lacks|limited|complain|poor|slow|buggy|outdated|difficult|avoid|issue|downside|worse|clunky)\b/i;

export function sentimentFor(text: string, name: string, domain: string): "positive" | "neutral" | "negative" {
  const res = nameVariants(name, domain);
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).filter((s) => res.some((re) => re.test(s)));
  if (!sentences.length) return "neutral";
  let score = 0;
  for (const s of sentences) {
    if (POSITIVE.test(s)) score++;
    if (NEGATIVE.test(s)) score--;
  }
  return score > 0 ? "positive" : score < 0 ? "negative" : "neutral";
}

/** Points for one answer: 1.0 for #1, falling with rank; 0.5 for an unranked mention. */
export function answerPoints(mentioned: boolean, rank: number | null, sentiment: string): number {
  if (!mentioned) return 0;
  let p = rank ? Math.max(0.35, 1 - (rank - 1) * 0.15) : 0.5;
  if (sentiment === "positive") p = Math.min(1, p + 0.1);
  if (sentiment === "negative") p = Math.max(0.1, p - 0.2);
  return p;
}

export interface ScoredAnswer {
  rendered_prompt: string;
  brand_mentioned: boolean;
  brand_rank: number | null;
  brand_sentiment: string;
  competitor_mentioned: boolean;
  competitor_rank: number | null;
  competitor_sentiment: string;
  citations: Citation[];
}

export function visibilityScore(answers: ScoredAnswer[], who: "brand" | "competitor"): number {
  if (!answers.length) return 0;
  const total = answers.reduce(
    (sum, a) =>
      sum +
      (who === "brand"
        ? answerPoints(a.brand_mentioned, a.brand_rank, a.brand_sentiment)
        : answerPoints(a.competitor_mentioned, a.competitor_rank, a.competitor_sentiment)),
    0,
  );
  return Math.round((total / answers.length) * 100);
}

/**
 * Citation gaps: third-party sources the AI cited in answers where the competitor
 * was recommended but the brand was not. These are the pages to get listed on.
 */
export function citationGaps(answers: ScoredAnswer[], brandDomain: string, competitorDomain: string): CitationGap[] {
  const map = new Map<string, CitationGap>();
  for (const a of answers) {
    if (!a.competitor_mentioned || a.brand_mentioned) continue;
    for (const c of a.citations) {
      if (sameSite(c.domain, brandDomain) || sameSite(c.domain, competitorDomain)) continue;
      const gap = map.get(c.domain) ?? { domain: c.domain, count: 0, prompts: [], exampleUrl: c.url };
      gap.count++;
      if (!gap.prompts.includes(a.rendered_prompt)) gap.prompts.push(a.rendered_prompt);
      map.set(c.domain, gap);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 20);
}
