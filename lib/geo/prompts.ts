import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Citation, PromptTemplate } from "@/lib/types";
import { demoAnswer, enabledProviders, PLATFORM_LABEL, type PromptContext, type ProviderAnswer } from "@/lib/geo/providers";
import { extractBrands, mentions, rankIn, sentimentFor, shareOfVoice, type ScoredAnswer } from "@/lib/geo/scoring";

export const PROVIDER_TIMEOUT_MS = 15_000;

/** Prompts always come from Supabase so they can be edited without a deploy. */
export async function loadActiveTemplates(db: SupabaseClient): Promise<PromptTemplate[]> {
  const { data, error } = await db
    .from("prompt_templates")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`Could not load prompt templates: ${error.message}`);
  return (data ?? []) as PromptTemplate[];
}

export function needsCompetitor(template: string) {
  return /\{\{\s*competitor/i.test(template);
}

export function renderPrompt(template: string, ctx: PromptContext): string {
  const vars: Record<string, string> = {
    brand: ctx.brand,
    domain: ctx.domain,
    competitor: ctx.competitor,
    competitor_domain: ctx.competitorDomain,
    category: ctx.category,
  };
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key: string) => vars[key.toLowerCase()] ?? match);
}

async function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fn(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

export interface MatrixResult extends ScoredAnswer {
  template: PromptTemplate;
  provider: string;
  response_text: string;
  citations: Citation[];
  brands: string[];
  simulated: boolean;
}

export function scoreAnswer(answer: ProviderAnswer, rendered: string, ctx: PromptContext): ScoredAnswer & { brands: string[] } {
  const t = answer.text;
  const hasComp = Boolean(ctx.competitor);
  return {
    rendered_prompt: rendered,
    brand_mentioned: mentions(t, ctx.brand, ctx.domain),
    brand_rank: rankIn(t, ctx.brand, ctx.domain),
    brand_sentiment: sentimentFor(t, ctx.brand, ctx.domain),
    competitor_mentioned: hasComp && mentions(t, ctx.competitor, ctx.competitorDomain),
    competitor_rank: hasComp ? rankIn(t, ctx.competitor, ctx.competitorDomain) : null,
    competitor_sentiment: hasComp ? sentimentFor(t, ctx.competitor, ctx.competitorDomain) : "neutral",
    citations: answer.citations,
    brands: extractBrands(t),
  };
}

async function runPass(templates: PromptTemplate[], ctx: PromptContext, errors: string[]): Promise<MatrixResult[]> {
  const providers = enabledProviders();
  const results: MatrixResult[] = [];

  if (!providers.length) {
    // Demo mode: simulate every platform so the full report can be shown.
    for (const template of templates) {
      const rendered = renderPrompt(template.template_text, ctx);
      for (const p of Object.keys(PLATFORM_LABEL)) {
        const a = demoAnswer(rendered, ctx, p);
        results.push({ ...scoreAnswer(a, rendered, ctx), template, provider: p, response_text: a.text, simulated: true });
      }
    }
    return results;
  }

  const jobs = templates.flatMap((template) => {
    const rendered = renderPrompt(template.template_text, ctx);
    return providers.map((p) => ({
      template,
      rendered,
      promise: withTimeout((signal) => p.run(rendered, signal), PROVIDER_TIMEOUT_MS),
    }));
  });
  const settled = await Promise.allSettled(jobs.map((j) => j.promise));
  settled.forEach((s, i) => {
    const job = jobs[i];
    if (s.status === "fulfilled" && s.value.text.trim()) {
      results.push({ ...scoreAnswer(s.value, job.rendered, ctx), template: job.template, provider: s.value.provider, response_text: s.value.text, simulated: false });
    } else if (s.status === "rejected") {
      errors.push(String(s.reason?.message ?? s.reason).slice(0, 200));
    }
  });
  // Keep the report complete if every engine failed on a prompt.
  for (const template of templates) {
    if (results.some((r) => r.template.id === template.id)) continue;
    const rendered = renderPrompt(template.template_text, ctx);
    const a = demoAnswer(rendered, ctx, providers[0].id);
    results.push({ ...scoreAnswer(a, rendered, ctx), template, provider: providers[0].id, response_text: a.text, simulated: true });
  }
  return results;
}

/**
 * Runs every template on every configured AI platform in parallel.
 * Pass 1 runs prompts that don't need a competitor; if the user gave none, the
 * most-recommended rival from pass 1 becomes the competitor for pass 2.
 */
export async function runPromptMatrix(
  templates: PromptTemplate[],
  baseCtx: PromptContext,
): Promise<{ results: MatrixResult[]; ctx: PromptContext; demoMode: boolean; errors: string[] }> {
  const errors: string[] = [];
  let ctx = { ...baseCtx };
  const first = templates.filter((t) => !needsCompetitor(t.template_text));
  const second = templates.filter((t) => needsCompetitor(t.template_text));

  const pass1 = await runPass(first, ctx, errors);

  if (!ctx.competitor) {
    const top = shareOfVoice(pass1, ctx.brand, ctx.domain).find((e) => !e.isYou);
    if (top) ctx = { ...ctx, competitor: top.name, competitorDomain: "" };
    // Re-score pass 1 against the discovered competitor.
    for (const r of pass1) {
      const s = scoreAnswer({ provider: r.provider, text: r.response_text, citations: r.citations, simulated: r.simulated }, r.rendered_prompt, ctx);
      Object.assign(r, s);
    }
  }

  const pass2 = ctx.competitor && second.length ? await runPass(second, ctx, errors) : [];
  const results = [...pass1, ...pass2];
  return { results, ctx, demoMode: results.some((r) => r.simulated), errors };
}
