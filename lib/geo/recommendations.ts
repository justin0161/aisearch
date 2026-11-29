import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CitationGap, Recommendation, TechnicalChecks } from "@/lib/types";
import { sameSite } from "@/lib/geo/domain";

/** Trigger keys the engine understands. Rules in `recommendation_rules` pick one of these. */
export const TRIGGERS: Record<string, string> = {
  always: "Always shown (general advice)",
  ai_bot_blocked: "An AI crawler is blocked or partly blocked in robots.txt",
  no_llms_txt: "No /llms.txt file",
  no_product_schema: "No Product structured data found",
  no_review_schema: "No AggregateRating/Review structured data",
  no_organization_schema: "No Organization structured data",
  no_faq: "No FAQ page or FAQPage schema",
  no_sitemap: "sitemap.xml not reachable",
  no_meta_description: "Homepage has no meta description",
  no_policy_pages: "Shipping or returns page not linked from homepage",
  no_about_page: "No About page linked",
  no_reviews: "No review widget/platform detected",
  no_og_tags: "Missing Open Graph tags",
  citation_gap: "AI cites sources for competitors that never mention you",
  not_in_discovery: "Not mentioned in any Discovery prompt answers",
  competitor_ahead: "Competitor's AI visibility score is higher",
  negative_sentiment: "At least one AI answer is negative about you",
  low_visibility: "AI Visibility Score below 30",
  platform_openai_zero: "Never mentioned by ChatGPT",
  platform_perplexity_zero: "Never mentioned by Perplexity",
  platform_gemini_zero: "Never mentioned by Gemini",
  platform_claude_zero: "Never mentioned by Claude",
};

export interface RuleRow {
  slug: string;
  trigger: string;
  title: string;
  description: string;
  how_to: string;
  category: string;
  impact: number;
  effort: string;
  sort_order: number;
}

export interface SourceRow {
  domain: string;
  name: string;
  source_type: string;
  how_to_get_listed: string;
  priority: number;
}

export interface Facts {
  technical: TechnicalChecks;
  gaps: CitationGap[];
  brand: string;
  domain: string;
  competitor: string;
  category: string;
  brandScore: number;
  competitorScore: number;
  discoveryMentioned: boolean;
  anyNegative: boolean;
  platformMentions: Record<string, number>;
}

export async function loadKnowledge(db: SupabaseClient) {
  const [rules, sources] = await Promise.all([
    db.from("recommendation_rules").select("*").eq("is_active", true).order("sort_order"),
    db.from("citation_sources").select("*").eq("is_active", true),
  ]);
  return { rules: (rules.data ?? []) as RuleRow[], sources: (sources.data ?? []) as SourceRow[] };
}

/** Attach "how to get listed" guidance and re-rank gaps by source priority. */
export function enrichGaps(gaps: CitationGap[], sources: SourceRow[]): CitationGap[] {
  return gaps
    .map((g) => {
      const s = sources.find((src) => sameSite(g.domain, src.domain));
      return s ? { ...g, sourceName: s.name, sourceType: s.source_type, howTo: s.how_to_get_listed } : g;
    })
    .sort((a, b) => {
      const pa = sources.find((s) => sameSite(a.domain, s.domain))?.priority ?? 3;
      const pb = sources.find((s) => sameSite(b.domain, s.domain))?.priority ?? 3;
      return b.count * pb - a.count * pa;
    });
}

function firedTriggers(f: Facts): Map<string, Record<string, string>> {
  const t = f.technical;
  const s = t.store;
  const fired = new Map<string, Record<string, string>>();
  const on = (key: string, cond: boolean, vars: Record<string, string> = {}) => cond && fired.set(key, vars);

  const blocked = t.bots.filter((b) => b.status !== "allowed").map((b) => b.bot);
  on("always", true);
  on("ai_bot_blocked", blocked.length > 0, { blocked_bots: blocked.join(", ") });
  on("no_llms_txt", !t.llmsTxtFound);
  on("no_product_schema", t.reachable && !s.hasProductSchema);
  on("no_review_schema", t.reachable && !s.hasReviewSchema);
  on("no_organization_schema", t.reachable && !s.hasOrganizationSchema);
  on("no_faq", t.reachable && !s.hasFaq);
  on("no_sitemap", !s.hasSitemap);
  on("no_meta_description", t.reachable && !t.metaDescription);
  on("no_policy_pages", t.reachable && !(s.hasShippingPage && s.hasReturnsPage));
  on("no_about_page", t.reachable && !s.hasAboutPage);
  on("no_reviews", t.reachable && !s.hasReviewsWidget);
  on("no_og_tags", t.reachable && !s.hasOgTags);
  const top = f.gaps[0];
  on("citation_gap", Boolean(top), { top_gap: top?.sourceName ?? top?.domain ?? "" });
  on("not_in_discovery", !f.discoveryMentioned);
  on("competitor_ahead", Boolean(f.competitor) && f.competitorScore > f.brandScore);
  on("negative_sentiment", f.anyNegative);
  on("low_visibility", f.brandScore < 30);
  for (const [p, n] of Object.entries(f.platformMentions)) on(`platform_${p}_zero`, n === 0);
  return fired;
}

function fill(text: string, vars: Record<string, string>): string {
  return text
    .replace(/\\n/g, "\n")
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, k: string) => vars[k.toLowerCase()] ?? m);
}

export function buildRecommendations(rules: RuleRow[], f: Facts): Recommendation[] {
  const fired = firedTriggers(f);
  const base = { brand: f.brand, domain: f.domain, competitor: f.competitor || "your top competitor", category: f.category };
  return rules
    .filter((r) => fired.has(r.trigger))
    .map((r) => {
      const vars = { ...base, ...fired.get(r.trigger) };
      return {
        slug: r.slug,
        title: fill(r.title, vars),
        description: fill(r.description, vars),
        how_to: fill(r.how_to, vars),
        category: r.category,
        impact: r.impact,
        effort: r.effort,
      };
    })
    .sort((a, b) => b.impact - a.impact);
}

/**
 * Keeps a store's action plan in sync with its latest scan:
 * new issues become tasks, open tasks whose issue disappeared are auto-completed
 * (the "we noticed you fixed it" moment), and finished tasks stay finished.
 */
export async function syncSiteTasks(db: SupabaseClient, siteId: string, userId: string, recs: Recommendation[]) {
  const { data: existing } = await db.from("site_tasks").select("rule_slug, status").eq("site_id", siteId);
  const known = new Map((existing ?? []).map((t) => [t.rule_slug as string, t.status as string]));
  const fresh = recs.filter((r) => !known.has(r.slug));
  if (fresh.length) {
    await db.from("site_tasks").insert(
      fresh.map((r) => ({
        site_id: siteId,
        user_id: userId,
        rule_slug: r.slug,
        title: r.title,
        description: r.description,
        how_to: r.how_to,
        category: r.category,
        impact: r.impact,
        effort: r.effort,
      })),
    );
  }
  // Reopen tasks the user marked done if the issue is detected again? No — respect the user.
  const stillFiring = new Set(recs.map((r) => r.slug));
  const resolved = [...known.entries()].filter(([slug, status]) => status === "todo" && !stillFiring.has(slug)).map(([slug]) => slug);
  if (resolved.length) {
    await db
      .from("site_tasks")
      .update({ status: "done", completed_at: new Date().toISOString() })
      .eq("site_id", siteId)
      .in("rule_slug", resolved);
  }
  // Refresh wording of open tasks (e.g. new competitor name) without touching status.
  await Promise.all(
    recs
      .filter((r) => known.get(r.slug) === "todo")
      .map((r) =>
        db.from("site_tasks").update({ title: r.title, description: r.description, how_to: r.how_to }).eq("site_id", siteId).eq("rule_slug", r.slug),
      ),
  );
  return { added: fresh.length, autoCompleted: resolved.length };
}
