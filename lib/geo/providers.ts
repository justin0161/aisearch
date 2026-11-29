import "server-only";
import type { Citation } from "@/lib/types";
import { hostOf } from "@/lib/geo/domain";

export interface ProviderAnswer {
  provider: string;
  text: string;
  citations: Citation[];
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
  "You are a helpful assistant answering a buyer's research question. Answer concisely, name specific products, and use a numbered list when ranking.";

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
  label: "ChatGPT (OpenAI web search)",
  enabled: () => Boolean(process.env.OPENAI_API_KEY),
  async run(prompt, signal) {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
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
    return { provider: "openai", text: text || data.output_text || "", citations: toCitations(urls) };
  },
};

const perplexity: Provider = {
  id: "perplexity",
  label: "Perplexity (Sonar)",
  enabled: () => Boolean(process.env.PERPLEXITY_API_KEY),
  async run(prompt, signal) {
    const res = await fetch("https://api.perplexity.ai/chat/completions", {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}`,
      },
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
    return { provider: "perplexity", text, citations: toCitations(urls) };
  },
};

const gemini: Provider = {
  id: "gemini",
  label: "Gemini (Google Search grounding)",
  enabled: () => Boolean(process.env.GEMINI_API_KEY),
  async run(prompt, signal) {
    const model = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          tools: [{ google_search: {} }],
        }),
      },
    );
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
    return { provider: "gemini", text, citations };
  },
};

export const PROVIDERS: Provider[] = [openai, perplexity, gemini];

export function enabledProviders(): Provider[] {
  return PROVIDERS.filter((p) => p.enabled());
}

export function providerLabel(id: string): string {
  if (id === "demo") return "Demo engine (simulated)";
  return PROVIDERS.find((p) => p.id === id)?.label ?? id;
}

// ---------------------------------------------------------------------------
// Demo provider: deterministic, realistic-looking answers used when no AI key
// is configured, so the full product can be demoed end to end.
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

const FILLER_BRANDS = ["Northbeam", "Lumora", "Stackwise", "Brightlane", "Corefold", "Quillio", "Vantafy", "Meridian HQ"];
const SOURCE_POOL = [
  "https://www.g2.com/categories",
  "https://www.capterra.com/reviews",
  "https://www.reddit.com/r/SaaS/comments/best_tools",
  "https://www.techradar.com/best/software",
  "https://www.forbes.com/advisor/business/software",
  "https://www.producthunt.com/categories",
  "https://zapier.com/blog/best-apps",
  "https://www.youtube.com/watch?v=review",
  "https://www.pcmag.com/picks/the-best-software",
  "https://medium.com/@founders/tool-stack",
];
const REASONS = [
  "strong feature set and a polished onboarding experience",
  "generous free tier and transparent pricing",
  "excellent integrations with the tools teams already use",
  "top-rated support and an active community",
  "scales well from small teams to enterprise",
  "fast setup and an intuitive interface",
];

export function demoAnswer(prompt: string, ctx: PromptContext): ProviderAnswer {
  const rand = rng(hash(`${ctx.domain}|${ctx.competitorDomain}|${prompt}`));
  const brandShows = rand() < 0.45 || prompt.includes(ctx.brand);
  const fillers = [...FILLER_BRANDS].sort(() => rand() - 0.5).slice(0, 4);
  const entities = [ctx.competitor, ...fillers];
  if (brandShows) entities.splice(1 + Math.floor(rand() * 3), 0, ctx.brand);
  const list = entities.slice(0, 5);
  // The competitor usually leads; occasionally the brand does.
  if (brandShows && rand() < 0.2) {
    const i = list.indexOf(ctx.brand);
    [list[0], list[i]] = [list[i], list[0]];
  }

  const intro = `Here's a quick, research-based overview for ${ctx.category}:`;
  const body = list
    .map((name, i) => `${i + 1}. **${name}** — ${REASONS[Math.floor(rand() * REASONS.length)]}.`)
    .join("\n");
  const outro = brandShows
    ? `${ctx.brand} is a solid choice if you value ${REASONS[Math.floor(rand() * REASONS.length)]}, while ${ctx.competitor} remains the most frequently recommended option.`
    : `${ctx.competitor} is the most frequently recommended option in reviews and community discussions.`;

  const sources = [...SOURCE_POOL].sort(() => rand() - 0.5).slice(0, 3 + Math.floor(rand() * 3));
  sources.push(`https://${ctx.competitorDomain}/`);
  if (brandShows && rand() < 0.5) sources.push(`https://${ctx.domain}/`);

  return {
    provider: "demo",
    text: `${intro}\n\n${body}\n\n${outro}`,
    citations: toCitations(sources.map((url) => ({ url }))),
  };
}
