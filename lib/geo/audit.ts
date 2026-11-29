import "server-only";
import { randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { brandFromDomain } from "@/lib/geo/domain";
import { crawlDomain } from "@/lib/geo/crawler";
import { loadActiveTemplates, runPromptMatrix } from "@/lib/geo/prompts";
import { citationGaps, visibilityScore } from "@/lib/geo/scoring";
import { enabledProviders } from "@/lib/geo/providers";
import type { AuditResultRow, AuditRow, PublicAudit, PublicAuditResult } from "@/lib/types";

const CACHE_MS = 24 * 60 * 60 * 1000;

function shortName(name: string | null | undefined, domain: string): string {
  if (name && name.length <= 28 && !/[|—–:]/.test(name)) return name;
  return brandFromDomain(domain);
}

export async function createAudit(input: {
  domain: string;
  competitorDomain: string;
  category?: string | null;
  userId?: string | null;
}): Promise<{ id: string; sessionToken: string; cached: boolean }> {
  const db = createAdminClient();
  const sessionToken = randomBytes(24).toString("base64url");
  const userId = input.userId ?? null;
  const category = input.category?.trim() || null;

  // 24h cache: reuse a completed scan of the same pair instead of re-querying every AI engine.
  const since = new Date(Date.now() - CACHE_MS).toISOString();
  let cacheQuery = db
    .from("audits")
    .select("*")
    .eq("domain", input.domain)
    .eq("competitor_domain", input.competitorDomain)
    .eq("status", "complete")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  if (category) cacheQuery = cacheQuery.eq("inferred_category", category);
  const { data: cachedRows } = await cacheQuery;
  const cached = cachedRows?.[0] as AuditRow | undefined;

  if (cached) {
    const { data: newAudit, error } = await db
      .from("audits")
      .insert({
        user_id: userId,
        session_token: sessionToken,
        domain: cached.domain,
        competitor_domain: cached.competitor_domain,
        inferred_category: cached.inferred_category,
        brand_score: cached.brand_score,
        competitor_score: cached.competitor_score,
        technical_checks: cached.technical_checks,
        citation_gaps: cached.citation_gaps,
        status: "complete",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const { data: oldResults } = await db.from("audit_results").select("*").eq("audit_id", cached.id);
    const { data: templates } = await db.from("prompt_templates").select("id,is_free_preview");
    const free = new Set((templates ?? []).filter((t) => t.is_free_preview).map((t) => t.id));
    if (oldResults?.length) {
      await db.from("audit_results").insert(
        (oldResults as AuditResultRow[]).map((r) => ({
          audit_id: newAudit.id,
          prompt_template_id: r.prompt_template_id,
          rendered_prompt: r.rendered_prompt,
          provider: r.provider,
          response_text: r.response_text,
          brand_mentioned: r.brand_mentioned,
          brand_rank: r.brand_rank,
          competitor_mentioned: r.competitor_mentioned,
          sentiment: r.sentiment,
          citations: r.citations,
          is_locked: userId ? false : !(r.prompt_template_id && free.has(r.prompt_template_id)),
        })),
      );
    }
    if (userId) await bumpUsage(userId);
    return { id: newAudit.id, sessionToken, cached: true };
  }

  const [brandSite, competitorSite, templates] = await Promise.all([
    crawlDomain(input.domain, category),
    crawlDomain(input.competitorDomain, category),
    loadActiveTemplates(db),
  ]);
  if (!templates.length) throw new Error("No active prompt templates — add some in /admin/prompts");

  const ctx = {
    brand: shortName(brandSite.technical.siteName, input.domain),
    domain: input.domain,
    competitor: shortName(competitorSite.technical.siteName, input.competitorDomain),
    competitorDomain: input.competitorDomain,
    category: brandSite.category,
  };

  const { results, demoMode, errors } = await runPromptMatrix(templates, ctx);

  const brandScore = visibilityScore(results, "brand");
  const competitorScore = visibilityScore(results, "competitor");
  const gaps = citationGaps(results, input.domain, input.competitorDomain);

  const { data: audit, error } = await db
    .from("audits")
    .insert({
      user_id: userId,
      session_token: sessionToken,
      domain: input.domain,
      competitor_domain: input.competitorDomain,
      inferred_category: category ?? brandSite.category,
      brand_score: brandScore,
      competitor_score: competitorScore,
      technical_checks: {
        ...brandSite.technical,
        brandName: ctx.brand,
        competitorName: ctx.competitor,
        competitorTechnicalScore: competitorSite.technical.score,
        demoMode,
        providerErrors: errors.slice(0, 5),
      },
      citation_gaps: gaps,
      status: "complete",
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  const { error: resErr } = await db.from("audit_results").insert(
    results.map((r) => ({
      audit_id: audit.id,
      prompt_template_id: r.template.id,
      rendered_prompt: r.rendered_prompt,
      provider: r.provider,
      response_text: r.response_text,
      brand_mentioned: r.brand_mentioned,
      brand_rank: r.brand_rank,
      competitor_mentioned: r.competitor_mentioned,
      sentiment: r.brand_sentiment,
      citations: r.citations,
      is_locked: userId ? false : !r.template.is_free_preview,
    })),
  );
  if (resErr) throw new Error(resErr.message);

  if (userId) await bumpUsage(userId);
  return { id: audit.id, sessionToken, cached: false };
}

async function bumpUsage(userId: string) {
  const db = createAdminClient();
  const { data } = await db.from("profiles").select("scans_used_this_month").eq("id", userId).single();
  if (data) {
    await db
      .from("profiles")
      .update({ scans_used_this_month: (data.scans_used_this_month ?? 0) + 1 })
      .eq("id", userId);
  }
}

/**
 * Loads an audit for display. Access: the owner, or anyone holding the session token
 * (anonymous preview). Locked transcripts are stripped here, on the server.
 */
export async function getPublicAudit(
  id: string,
  opts: { sessionToken?: string | null; userId?: string | null },
): Promise<PublicAudit | null> {
  const db = createAdminClient();
  const { data: audit } = await db.from("audits").select("*").eq("id", id).maybeSingle();
  if (!audit) return null;
  const a = audit as AuditRow;
  const isOwner = Boolean(opts.userId && a.user_id === opts.userId);
  const hasToken = Boolean(opts.sessionToken && opts.sessionToken === a.session_token);
  if (!isOwner && !hasToken) return null;

  const { data: rows } = await db
    .from("audit_results")
    .select("*, prompt_templates(name, category, sort_order)")
    .eq("audit_id", id);

  const unlocked = isOwner;
  const results: PublicAuditResult[] = (rows ?? [])
    .map((r) => {
      const { prompt_templates: tpl, ...rest } = r as AuditResultRow & {
        prompt_templates: { name: string; category: string; sort_order: number } | null;
      };
      const locked = rest.is_locked && !unlocked;
      return {
        ...rest,
        is_locked: locked,
        response_text: locked ? null : rest.response_text,
        citations: locked ? null : rest.citations,
        prompt_name: tpl?.name ?? null,
        prompt_category: tpl?.category ?? null,
        sort_order: tpl?.sort_order ?? 999,
      };
    })
    .sort((x, y) => x.sort_order - y.sort_order || x.provider.localeCompare(y.provider));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { session_token, ...safeAudit } = a;
  const tc = a.technical_checks as Record<string, unknown>;
  return {
    audit: unlocked
      ? safeAudit
      : {
          ...safeAudit,
          // Preview: hide the full gap list and llms.txt until signup.
          citation_gaps: (a.citation_gaps ?? []).slice(0, 2),
          technical_checks: { ...tc, generatedLlmsTxt: "" } as AuditRow["technical_checks"],
        },
    results,
    unlocked,
    demoMode: Boolean(tc?.demoMode),
    providers: [...new Set(results.map((r) => r.provider))],
  };
}

export function configuredProviderIds(): string[] {
  return enabledProviders().map((p) => p.id);
}
