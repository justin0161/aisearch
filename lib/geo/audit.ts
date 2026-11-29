import "server-only";
import { randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { brandFromDomain } from "@/lib/geo/domain";
import { crawlDomain } from "@/lib/geo/crawler";
import { loadActiveTemplates, runPromptMatrix, type MatrixResult } from "@/lib/geo/prompts";
import { citationGaps, visibilityScore, shareOfVoice } from "@/lib/geo/scoring";
import { PLATFORM_LABEL } from "@/lib/geo/providers";
import { buildRecommendations, enrichGaps, loadKnowledge, syncSiteTasks } from "@/lib/geo/recommendations";
import type { AuditResultRow, AuditRow, PlatformScore, PublicAudit, PublicAuditResult } from "@/lib/types";

const CACHE_MS = 24 * 60 * 60 * 1000;

function shortName(name: string | null | undefined, domain: string): string {
  if (name && name.length <= 28 && !/[|—–:]/.test(name)) return name;
  return brandFromDomain(domain);
}

function platformScores(results: MatrixResult[]): Record<string, PlatformScore> {
  const out: Record<string, PlatformScore> = {};
  for (const provider of [...new Set(results.map((r) => r.provider))]) {
    const rs = results.filter((r) => r.provider === provider);
    out[provider] = {
      provider,
      label: PLATFORM_LABEL[provider] ?? provider,
      score: visibilityScore(rs, "brand"),
      mentioned: rs.filter((r) => r.brand_mentioned).length,
      total: rs.length,
      simulated: rs.every((r) => r.simulated),
    };
  }
  return out;
}

/** Make sure the signed-in user tracks this store; returns the site id. */
async function ensureSite(userId: string, domain: string, category: string | null) {
  const db = createAdminClient();
  const { data } = await db
    .from("sites")
    .upsert({ user_id: userId, domain, category, last_scanned_at: new Date().toISOString() }, { onConflict: "user_id,domain" })
    .select("id")
    .single();
  return data?.id as string | undefined;
}

export async function createAudit(input: {
  domain: string;
  competitorDomain?: string | null;
  category?: string | null;
  userId?: string | null;
  skipCache?: boolean;
}): Promise<{ id: string; sessionToken: string; cached: boolean }> {
  const db = createAdminClient();
  const sessionToken = randomBytes(24).toString("base64url");
  const userId = input.userId ?? null;
  const category = input.category?.trim() || null;
  const competitorDomain = input.competitorDomain ?? "";

  // 24h cache: reuse a recent completed scan of the same store instead of re-querying every AI engine.
  if (!input.skipCache) {
    const since = new Date(Date.now() - CACHE_MS).toISOString();
    let q = db
      .from("audits")
      .select("*")
      .eq("domain", input.domain)
      .eq("competitor_domain", competitorDomain)
      .eq("status", "complete")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1);
    if (category) q = q.eq("inferred_category", category);
    const { data } = await q;
    const cached = data?.[0] as AuditRow | undefined;
    if (cached) return cloneAudit(cached, sessionToken, userId);
  }

  const [site, rival, templates, knowledge] = await Promise.all([
    crawlDomain(input.domain, category),
    competitorDomain ? crawlDomain(competitorDomain, category) : Promise.resolve(null),
    loadActiveTemplates(db),
    loadKnowledge(db),
  ]);
  if (!templates.length) throw new Error("No active prompt templates — add some in /admin");

  const { results, ctx, demoMode, errors } = await runPromptMatrix(templates, {
    brand: shortName(site.technical.siteName, input.domain),
    domain: input.domain,
    competitor: rival ? shortName(rival.technical.siteName, competitorDomain) : "",
    competitorDomain,
    category: site.category,
  });

  const brandScore = visibilityScore(results, "brand");
  const competitorScore = ctx.competitor ? visibilityScore(results, "competitor") : 0;
  const gaps = enrichGaps(citationGaps(results, input.domain, ctx.competitorDomain || "__none__"), knowledge.sources);
  const platforms = platformScores(results);
  const sov = shareOfVoice(results, ctx.brand, input.domain);
  const technical = { ...site.technical, brandName: ctx.brand, competitorName: ctx.competitor, demoMode, providerErrors: errors.slice(0, 5) };

  const recs = buildRecommendations(knowledge.rules, {
    technical,
    gaps,
    brand: ctx.brand,
    domain: input.domain,
    competitor: ctx.competitor,
    category: ctx.category,
    brandScore,
    competitorScore,
    discoveryMentioned: results.some((r) => r.template.category === "Discovery" && r.brand_mentioned),
    anyNegative: results.some((r) => r.brand_mentioned && r.brand_sentiment === "negative"),
    platformMentions: Object.fromEntries(Object.values(platforms).map((p) => [p.provider, p.mentioned])),
  });

  const siteId = userId ? await ensureSite(userId, input.domain, category ?? site.category) : null;

  const { data: audit, error } = await db
    .from("audits")
    .insert({
      user_id: userId,
      site_id: siteId ?? null,
      session_token: sessionToken,
      domain: input.domain,
      competitor_domain: competitorDomain,
      inferred_category: category ?? site.category,
      brand_score: brandScore,
      competitor_score: competitorScore,
      readiness_score: site.technical.score,
      technical_checks: technical,
      citation_gaps: gaps,
      platform_scores: platforms,
      share_of_voice: sov,
      recommendations: recs,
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
      brands: r.brands,
      is_simulated: r.simulated,
      is_locked: userId ? false : !r.template.is_free_preview,
    })),
  );
  if (resErr) throw new Error(resErr.message);

  if (userId && siteId) {
    await syncSiteTasks(db, siteId, userId, recs);
    await bumpUsage(userId);
  }
  return { id: audit.id, sessionToken, cached: false };
}

async function cloneAudit(cached: AuditRow, sessionToken: string, userId: string | null) {
  const db = createAdminClient();
  const siteId = userId ? await ensureSite(userId, cached.domain, cached.inferred_category) : null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, created_at: _c, session_token: _s, user_id: _u, site_id: _site, ...rest } = cached;
  const { data: newAudit, error } = await db
    .from("audits")
    .insert({ ...rest, user_id: userId, site_id: siteId ?? null, session_token: sessionToken })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const [{ data: oldResults }, { data: templates }] = await Promise.all([
    db.from("audit_results").select("*").eq("audit_id", cached.id),
    db.from("prompt_templates").select("id,is_free_preview"),
  ]);
  const free = new Set((templates ?? []).filter((t) => t.is_free_preview).map((t) => t.id));
  if (oldResults?.length) {
    await db.from("audit_results").insert(
      (oldResults as AuditResultRow[]).map((r) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, audit_id, created_at, ...row } = r;
        return { ...row, audit_id: newAudit.id, is_locked: userId ? false : !(r.prompt_template_id && free.has(r.prompt_template_id)) };
      }),
    );
  }
  if (userId && siteId) {
    await syncSiteTasks(db, siteId, userId, cached.recommendations ?? []);
    await bumpUsage(userId);
  }
  return { id: newAudit.id as string, sessionToken, cached: true };
}

async function bumpUsage(userId: string) {
  const db = createAdminClient();
  const { data } = await db.from("profiles").select("scans_used_this_month").eq("id", userId).single();
  if (data) await db.from("profiles").update({ scans_used_this_month: (data.scans_used_this_month ?? 0) + 1 }).eq("id", userId);
}

/** After an anonymous scan is claimed at signup, build the new store's action plan. */
export async function afterClaim(auditId: string, userId: string) {
  const db = createAdminClient();
  const { data } = await db.from("audits").select("site_id, recommendations").eq("id", auditId).single();
  if (data?.site_id) await syncSiteTasks(db, data.site_id, userId, data.recommendations ?? []);
}

/**
 * Loads an audit for display. Access: the owner, or anyone holding the session token
 * (anonymous preview). Locked data is stripped here, on the server.
 */
export async function getPublicAudit(id: string, opts: { sessionToken?: string | null; userId?: string | null }): Promise<PublicAudit | null> {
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
        brands: locked ? [] : rest.brands,
        prompt_name: tpl?.name ?? null,
        prompt_category: tpl?.category ?? null,
        sort_order: tpl?.sort_order ?? 999,
      };
    })
    .sort((x, y) => x.sort_order - y.sort_order || x.provider.localeCompare(y.provider));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { session_token, ...safe } = a;
  const totals = {
    gaps: (a.citation_gaps ?? []).length,
    recommendations: (a.recommendations ?? []).length,
    prompts: new Set(results.map((r) => r.prompt_template_id)).size,
  };
  return {
    audit: unlocked
      ? safe
      : {
          ...safe,
          // Preview: enough for the wow moment, the rest unlocks at signup.
          citation_gaps: (a.citation_gaps ?? []).slice(0, 1),
          recommendations: (a.recommendations ?? []).slice(0, 3),
          technical_checks: { ...a.technical_checks, generatedLlmsTxt: "" },
        },
    results,
    unlocked,
    demoMode: Boolean(a.technical_checks?.demoMode),
    totals,
  };
}
