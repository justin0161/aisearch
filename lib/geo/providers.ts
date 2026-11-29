import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Citation } from "@/lib/types";
import { hostOf } from "@/lib/geo/domain";

export interface ProviderAnswer {
  provider: string;
  text: string;
  citations: Citation[];
  simulated: boolean;
}

export interface PromptContext {
  brand: string;
  domain: string;
  competitor: string;
  competitorDomain: string;
  category: string;
}

interface Provider {
  id: string;
  label: string;
  enabled: () => boolean;
  run: (prompt: string, signal: AbortSignal) => Promise<ProviderAnswer>;
}

const SYSTEM =
  "You are a helpful shopping assistant answering a buyer's question. Recommend specific online stores and brands by name, use a numbered list when ranking, and keep it concise.";

function toCitations(urls: { url: string; title?: string }[]): Citation[] {
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const { url, title } of urls) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const domain = hostOf(url);
    if (domain) out.push({ url, domain, title });
  }
  return out.slice(0, 15);
}

const openai: Provider = {
  id: "openai",
  label: "ChatGPT",
  enabled: () => Boolean(process.env.OPENAI_API_KEY),
  async run(prompt, signal) {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        tools: [{ type: "web_search_preview" }],
        instructions: SYSTEM,
        input: prompt,
      }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    let text = "";
    const urls: { url: string; title?: string }[] = [];
    for (const item of data.output ?? []) {
      if (item.type !== "message") continue;
      for (const part of item.content ?? []) {
        if (part.type === "output_text") {
          text += part.text;
          for (const a of part.annotations ?? []) if (a.type === "url_citation") urls.push({ url: a.url, title: a.title });
        }
      }
    }
    return { provider: "openai", text: text || data.output_text || "", citations: toCitations(urls), simulated: false };
  },
};

const perplexity: Provider = {
  id: "perplexity",
  label: "Perplexity",
  enabled: () => Boolean(process.env.PERPLEXITY_API_KEY),
  async run(prompt, signal) {
    const res = await fetch("https://api.perplexity.ai/chat/completions", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}` },
      body: JSON.stringify({
        model: process.env.PERPLEXITY_MODEL ?? "sonar",
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Perplexity ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const text: string = data.choices?.[0]?.message?.content ?? "";
    const urls: { url: string; title?: string }[] = [
      ...(data.search_results ?? []).map((r: { url: string; title?: string }) => ({ url: r.url, title: r.title })),
      ...(data.citations ?? []).map((u: string) => ({ url: u })),
    ];
    return { provider: "perplexity", text, citations: toCitations(urls), simulated: false };
  },
};

const gemini: Provider = {
  id: "gemini",
  label: "Gemini",
  enabled: () => Boolean(process.env.GEMINI_API_KEY),
  async run(prompt, signal) {
    const model = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      signal,
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
      }),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const cand = data.candidates?.[0];
    const text: string = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
    // Grounding chunk URIs are Google redirect links; the title carries the source domain.
    const chunks: { web?: { uri: string; title?: string } }[] = cand?.groundingMetadata?.groundingChunks ?? [];
    const citations: Citation[] = [];
    const seen = new Set<string>();
    for (const c of chunks) {
      if (!c.web?.uri) continue;
      const titleDomain = c.web.title && /\./.test(c.web.title) ? c.web.title.replace(/^www\./, "").toLowerCase() : "";
      const domain = titleDomain || hostOf(c.web.uri);
      if (!domain || seen.has(domain)) continue;
      seen.add(domain);
      citations.push({ url: c.web.uri, domain, title: c.web.title });
    }
    return { provider: "gemini", text, citations, simulated: false };
  },
};

let anthropicClient: Anthropic | null = null;
const claude: Provider = {
  id: "claude",
  label: "Claude",
  enabled: () => Boolean(process.env.ANTHROPIC_API_KEY),
  async run(prompt, signal) {
    anthropicClient ??= new Anthropic();
    const response = await anthropicClient.beta.messages.create(
      {
        model: process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5",
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: SYSTEM,
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }],
        messages: [{ role: "user", content: prompt }],
      },
      { signal, maxRetries: 0 },
    );
    if (response.stop_reason === "refusal") throw new Error("Claude declined this prompt");
    let text = "";
    const urls: { url: string; title?: string }[] = [];
    for (const block of response.content) {
      if (block.type === "text") {
        text += block.text;
        for (const c of block.citations ?? []) {
          if (c.type === "web_search_result_location") urls.push({ url: c.url, title: c.title ?? undefined });
        }
      } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) if (r.type === "web_search_result") urls.push({ url: r.url, title: r.title });
      }
    }
    return { provider: "claude", text, citations: toCitations(urls), simulated: false };
  },
};

export const PROVIDERS: Provider[] = [openai, perplexity, gemini, claude];

export function enabledProviders(): Provider[] {
  return PROVIDERS.filter((p) => p.enabled());
}

export const PLATFORM_LABEL: Record<string, string> = {
  openai: "ChatGPT",
  perplexity: "Perplexity",
  gemini: "Gemini",
  claude: "Claude",
};

// ---------------------------------------------------------------------------
// Demo engine: deterministic, realistic-looking answers per platform, used when
// no AI key is configured so the whole product can be demoed end to end.
// Every simulated answer is flagged and labelled in the UI.
// ---------------------------------------------------------------------------
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let t = seed;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const FILLER_STORES = ["Northbeam Supply", "Lumora", "Brightlane & Co", "Oakhaven Goods", "Marlow Studio", "Quillio", "Vantage Row", "Meridian Market"];
const SOURCE_POOL = [
  "https://www.reddit.com/r/BuyItForLife/comments/best_stores",
  "https://www.trustpilot.com/review/category",
  "https://www.nytimes.com/wirecutter/reviews/best",
  "https://www.youtube.com/watch?v=haul-review",
  "https://www.forbes.com/vetted/best",
  "https://www.buzzfeed.com/shopping/best",
  "https://www.goodhousekeeping.com/product-reviews",
  "https://www.tiktok.com/discover/best",
  "https://www.amazon.com/best-sellers",
  "https://www.etsy.com/market",
];
const REASONS = [
  "great reviews for quality and fit",
  "fast, free shipping and easy returns",
  "strong value for money",
  "a curated range and excellent customer service",
  "loved on Reddit for durability",
  "ethically made with transparent sourcing",
];

export function demoAnswer(prompt: string, ctx: PromptContext, provider: string): ProviderAnswer {
  const rand = rng(hash(`${provider}|${ctx.domain}|${ctx.competitorDomain}|${prompt}`));
  const brandBias = { openai: 0.35, perplexity: 0.5, gemini: 0.3, claude: 0.4 }[provider] ?? 0.4;
  const brandShows = prompt.includes(ctx.brand) || rand() < brandBias;
  const fillers = [...FILLER_STORES].sort(() => rand() - 0.5).slice(0, 4);
  const list = [...(ctx.competitor ? [ctx.competitor] : []), ...fillers];
  if (brandShows) list.splice(1 + Math.floor(rand() * 3), 0, ctx.brand);
  const top = list.slice(0, 5);
  if (brandShows && rand() < 0.2) {
    const i = top.indexOf(ctx.brand);
    if (i > 0) [top[0], top[i]] = [top[i], top[0]];
  }
  const reason = () => REASONS[Math.floor(rand() * REASONS.length)];
  const body = top.map((name, i) => `${i + 1}. **${name}** — ${reason()}.`).join("\n");
  const outro = brandShows
    ? `${ctx.brand} is a solid pick if you want ${reason()}.`
    : `${top[0]} is the most frequently recommended option in reviews and buyer discussions.`;
  const sources = [...SOURCE_POOL].sort(() => rand() - 0.5).slice(0, 3 + Math.floor(rand() * 3));
  if (ctx.competitorDomain) sources.push(`https://${ctx.competitorDomain}/`);
  if (brandShows && rand() < 0.5) sources.push(`https://${ctx.domain}/`);
  return {
    provider,
    text: `Here are some of the best options for ${ctx.category}:\n\n${body}\n\n${outro}`,
    citations: toCitations(sources.map((url) => ({ url }))),
    simulated: true,
  };
}
