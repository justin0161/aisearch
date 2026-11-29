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

// ---------------------------------------------------------------------------
// Competitor discovery & share of voice
// ---------------------------------------------------------------------------
const GENERIC = /^(the |a |an )?(best|top|budget|premium|option|options|overall|runner|pick|why|note|tip|pros|cons|price|pricing|summary|conclusion|verdict|shipping|returns|quality|value|sources?)\b/i;

/** Pull the store/brand names an AI answer recommends from its ranked list items. */
export function extractBrands(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const m = line.match(/^(?:\d+[.)]|[-*•])\s+(.*)$/);
    if (!m) continue;
    let item = m[1].replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
    const bold = item.match(/\*\*([^*]{2,60})\*\*/);
    item = bold ? bold[1] : item.split(/\s[—–-]\s|:\s|\s\(/)[0];
    item = item.replace(/[*_`#]/g, "").replace(/[.:,;]+$/, "").trim();
    if (item.length < 2 || item.length > 40 || item.split(/\s+/).length > 5) continue;
    if (GENERIC.test(item)) continue;
    if (!out.some((o) => normName(o) === normName(item))) out.push(item);
  }
  return out.slice(0, 10);
}

export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/\.(com|co\.uk|co|net|org|store|shop|io)$/, "")
    .replace(/\b(inc|ltd|llc|co|company|store|shop|official)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

export interface SovInput {
  brands: string[];
  brand_mentioned: boolean;
  brand_rank: number | null;
}

export function shareOfVoice(results: SovInput[], brand: string, domain: string) {
  const you = normName(brand);
  const youDomain = normName(domain);
  const map = new Map<string, { name: string; mentions: number; ranks: number[]; isYou: boolean }>();
  for (const r of results) {
    const seen = new Set<string>();
    r.brands.forEach((name, i) => {
      const key = normName(name);
      if (!key || seen.has(key)) return;
      seen.add(key);
      const isYou = key === you || key === youDomain;
      const k = isYou ? "__you__" : key;
      const e = map.get(k) ?? { name: isYou ? brand : name, mentions: 0, ranks: [], isYou };
      e.mentions++;
      e.ranks.push(i + 1);
      map.set(k, e);
    });
    if (r.brand_mentioned && !seen.has(you) && !seen.has(youDomain)) {
      const e = map.get("__you__") ?? { name: brand, mentions: 0, ranks: [], isYou: true };
      e.mentions++;
      if (r.brand_rank) e.ranks.push(r.brand_rank);
      map.set("__you__", e);
    }
  }
  if (!map.has("__you__")) map.set("__you__", { name: brand, mentions: 0, ranks: [], isYou: true });
  const total = results.length || 1;
  return [...map.values()]
    .map((e) => ({
      name: e.name,
      mentions: e.mentions,
      share: Math.round((e.mentions / total) * 100),
      avgRank: e.ranks.length ? Math.round((e.ranks.reduce((a, b) => a + b, 0) / e.ranks.length) * 10) / 10 : null,
      isYou: e.isYou,
    }))
    .sort((a, b) => b.mentions - a.mentions || (a.avgRank ?? 99) - (b.avgRank ?? 99))
    .slice(0, 12);
}
