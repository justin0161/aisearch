import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Citation, PromptTemplate } from "@/lib/types";
import { demoAnswer, enabledProviders, type PromptContext, type ProviderAnswer } from "@/lib/geo/providers";
import { mentions, rankIn, sentimentFor, type ScoredAnswer } from "@/lib/geo/scoring";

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
}

export function scoreAnswer(answer: ProviderAnswer, rendered: string, ctx: PromptContext): ScoredAnswer {
  const t = answer.text;
  return {
    rendered_prompt: rendered,
    brand_mentioned: mentions(t, ctx.brand, ctx.domain),
    brand_rank: rankIn(t, ctx.brand, ctx.domain),
    brand_sentiment: sentimentFor(t, ctx.brand, ctx.domain),
    competitor_mentioned: mentions(t, ctx.competitor, ctx.competitorDomain),
    competitor_rank: rankIn(t, ctx.competitor, ctx.competitorDomain),
    competitor_sentiment: sentimentFor(t, ctx.competitor, ctx.competitorDomain),
    citations: answer.citations,
  };
}

/**
 * Runs every template against every configured provider in parallel.
 * Providers without a key are skipped; if no provider produced an answer for a
 * prompt, a deterministic demo answer is used so the report always renders.
 */
export async function runPromptMatrix(
  templates: PromptTemplate[],
  ctx: PromptContext,
): Promise<{ results: MatrixResult[]; demoMode: boolean; errors: string[] }> {
  const providers = enabledProviders();
  const errors: string[] = [];

  const jobs = templates.flatMap((template) => {
    const rendered = renderPrompt(template.template_text, ctx);
    return providers.map((p) => ({
      template,
      rendered,
      promise: withTimeout((signal) => p.run(rendered, signal), PROVIDER_TIMEOUT_MS),
    }));
  });

  const settled = await Promise.allSettled(jobs.map((j) => j.promise));
  const results: MatrixResult[] = [];
  settled.forEach((s, i) => {
    const job = jobs[i];
    if (s.status === "fulfilled" && s.value.text.trim()) {
      results.push({
        ...scoreAnswer(s.value, job.rendered, ctx),
        template: job.template,
        provider: s.value.provider,
        response_text: s.value.text,
      });
    } else if (s.status === "rejected") {
      errors.push(String(s.reason?.message ?? s.reason).slice(0, 200));
    }
  });

  let usedDemo = false;
  for (const template of templates) {
    if (results.some((r) => r.template.id === template.id)) continue;
    usedDemo = true;
    const rendered = renderPrompt(template.template_text, ctx);
    const answer = demoAnswer(rendered, ctx);
    results.push({ ...scoreAnswer(answer, rendered, ctx), template, provider: answer.provider, response_text: answer.text });
  }

  return { results, demoMode: usedDemo, errors };
}
