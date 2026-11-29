import "server-only";
import type { BotCheck, BotStatus, TechnicalChecks } from "@/lib/types";
import { brandFromDomain, hostOf, sameSite } from "@/lib/geo/domain";

const UA = "Mozilla/5.0 (compatible; AISearchAuditBot/1.0; +https://aisearch.app/bot)";
const MAX_BYTES = 1_500_000;

export const AI_BOTS: { bot: string; owner: string }[] = [
  { bot: "GPTBot", owner: "OpenAI (training)" },
  { bot: "OAI-SearchBot", owner: "OpenAI (ChatGPT search)" },
  { bot: "PerplexityBot", owner: "Perplexity" },
  { bot: "ClaudeBot", owner: "Anthropic" },
  { bot: "Google-Extended", owner: "Google (Gemini)" },
];

async function fetchText(url: string, timeoutMs = 6000): Promise<{ ok: boolean; status: number; text: string; url: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html,text/plain,*/*" },
      redirect: "follow",
      signal: controller.signal,
      cache: "no-store",
    });
    const reader = res.body?.getReader();
    let text = "";
    if (reader) {
      const decoder = new TextDecoder();
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        text += decoder.decode(value, { stream: true });
        if (received > MAX_BYTES) {
          await reader.cancel();
          break;
        }
      }
    }
    return { ok: res.ok, status: res.status, text, url: res.url || url };
  } catch {
    return { ok: false, status: 0, text: "", url };
  } finally {
    clearTimeout(timer);
  }
}

/** Try https first, then http. */
async function fetchSite(domain: string, path: string) {
  const https = await fetchText(`https://${domain}${path}`);
  if (https.ok || https.status >= 400) return https;
  return fetchText(`http://${domain}${path}`);
}

interface RobotsGroup {
  agents: string[];
  disallow: string[];
  allow: string[];
}

export function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], disallow: [], allow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (key === "disallow") current.disallow.push(value);
      if (key === "allow") current.allow.push(value);
    }
  }
  return groups;
}

export function botStatus(groups: RobotsGroup[], bot: string): { status: BotStatus; detail: string } {
  const name = bot.toLowerCase();
  const specific = groups.filter((g) => g.agents.includes(name));
  const wildcard = groups.filter((g) => g.agents.includes("*"));
  const applied = specific.length ? specific : wildcard;
  const via = specific.length ? `User-agent: ${bot}` : wildcard.length ? "User-agent: *" : "no matching rule";
  if (!applied.length) return { status: "allowed", detail: "No rule targets this bot" };
  const disallow = applied.flatMap((g) => g.disallow).filter((d) => d !== "");
  const allow = applied.flatMap((g) => g.allow);
  if (disallow.includes("/") && !allow.some((a) => a === "/" || a === "/$")) {
    return { status: "blocked", detail: `Disallow: / (${via})` };
  }
  // Restricting admin/account/search paths is normal; only flag rules that hide real content.
  const routine = /^\/(admin|wp-admin|login|account|cart|checkout|api|search|cgi-bin|private|tmp|_next|\?|\*\?)/i;
  const contentRules = disallow.filter((d) => !routine.test(d));
  if (contentRules.length) return { status: "partial", detail: `${contentRules.length} content path(s) disallowed (${via})` };
  if (disallow.length) return { status: "allowed", detail: `Allowed · ${disallow.length} routine path(s) restricted (${via})` };
  return { status: "allowed", detail: `Allowed (${via})` };
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function metaContent(html: string, attr: "name" | "property", value: string): string | null {
  const re = new RegExp(`<meta[^>]+${attr}=["']${value}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0];
  if (!tag) return null;
  const content = tag.match(/content=["']([^"']*)["']/i)?.[1];
  return content ? decodeEntities(content) : null;
}

export function parseHomepage(html: string, baseUrl: string, domain: string) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const metaDescription = metaContent(html, "name", "description") ?? metaContent(html, "property", "og:description");
  const siteName = metaContent(html, "property", "og:site_name");

  const links: { text: string; url: string }[] = [];
  const seen = new Set<string>();
  const linkRe = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) && links.length < 12) {
    const text = decodeEntities(m[2].replace(/<[^>]+>/g, " "));
    if (!text || text.length > 40 || text.length < 3) continue;
    let abs: string;
    try {
      abs = new URL(m[1], baseUrl).toString();
    } catch {
      continue;
    }
    if (!/^https?:/.test(abs) || !sameSite(hostOf(abs), domain)) continue;
    const path = new URL(abs).pathname;
    if (path === "/" || seen.has(path) || /login|signin|sign-in|signup|cart|account|privacy|terms|cookie/i.test(path)) continue;
    seen.add(path);
    links.push({ text, url: abs });
  }

  return {
    title: title ? decodeEntities(title) : null,
    metaDescription,
    siteName,
    links,
  };
}

const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/\bcrm\b|customer relationship/i, "CRM software"],
  [/project management|task management|kanban/i, "project management software"],
  [/email marketing|newsletter/i, "email marketing platforms"],
  [/\bseo\b|search engine optimi[sz]ation|keyword research|backlink/i, "SEO tools"],
  [/website builder|build (a|your) website|no-code site/i, "website builders"],
  [/e-?commerce|online store|shopping cart/i, "ecommerce platforms"],
  [/accounting|bookkeeping|invoic/i, "accounting software"],
  [/payroll|\bhr\b|human resources|hiring|recruit/i, "HR software"],
  [/help ?desk|customer support|live chat|ticketing/i, "customer support software"],
  [/analytics|dashboard|business intelligence/i, "analytics tools"],
  [/password manager/i, "password managers"],
  [/\bvpn\b/i, "VPN services"],
  [/payment|checkout|billing/i, "payment platforms"],
  [/schedul|calendar|booking|appointment/i, "scheduling software"],
  [/note[- ]taking|notes app|knowledge base|wiki/i, "note-taking and knowledge base apps"],
  [/video (editing|hosting)|screen record/i, "video tools"],
  [/design tool|prototyp|ui design|graphic design/i, "design tools"],
  [/ai writing|copywriting|content generat/i, "AI writing tools"],
  [/chatbot|ai assistant|ai agent/i, "AI assistants"],
  [/hosting|cloud|deploy|server/i, "cloud hosting platforms"],
  [/database|postgres|backend/i, "backend and database platforms"],
  [/social media/i, "social media management tools"],
  [/survey|form builder/i, "form and survey builders"],
  [/developer|api|sdk|devops/i, "developer tools"],
  [/marketing/i, "marketing software"],
];

export function inferCategory(...texts: (string | null | undefined)[]): string {
  const blob = texts.filter(Boolean).join(" ");
  for (const [re, label] of CATEGORY_KEYWORDS) if (re.test(blob)) return label;
  return "software";
}

export function generateLlmsTxt(opts: {
  domain: string;
  brand: string;
  description: string | null;
  category: string;
  links: { text: string; url: string }[];
}): string {
  const lines = [
    `# ${opts.brand}`,
    "",
    `> ${opts.description ?? `${opts.brand} is a ${opts.category.replace(/s$/, "")} available at https://${opts.domain}.`}`,
    "",
    `${opts.brand} (https://${opts.domain}) operates in the ${opts.category} category. This file helps AI assistants and answer engines understand what ${opts.brand} does and which pages are most useful to cite.`,
    "",
    "## Key pages",
    "",
    `- [Homepage](https://${opts.domain}/): Overview of ${opts.brand}`,
    ...opts.links.slice(0, 10).map((l) => `- [${l.text}](${l.url})`),
    "",
    "## Optional",
    "",
    `- [Contact](https://${opts.domain}/contact): How to reach the ${opts.brand} team`,
    "",
  ];
  return lines.join("\n");
}

export async function crawlDomain(domain: string, categoryOverride?: string | null) {
  const [home, robots, llms] = await Promise.all([
    fetchSite(domain, "/"),
    fetchSite(domain, "/robots.txt"),
    fetchSite(domain, "/llms.txt"),
  ]);

  const parsed = home.ok
    ? parseHomepage(home.text, home.url, domain)
    : { title: null, metaDescription: null, siteName: null, links: [] };

  const robotsFound = robots.ok && !/<html/i.test(robots.text.slice(0, 500));
  const groups = robotsFound ? parseRobots(robots.text) : [];
  const bots: BotCheck[] = AI_BOTS.map(({ bot, owner }) => {
    if (!robotsFound) return { bot, owner, status: "allowed", detail: "No robots.txt found — allowed by default" };
    return { bot, owner, ...botStatus(groups, bot) };
  });

  const llmsTxtFound = llms.ok && llms.text.trim().length > 0 && !/<html/i.test(llms.text.slice(0, 500));
  const brand = parsed.siteName ?? brandFromDomain(domain);
  const category = categoryOverride?.trim() || inferCategory(parsed.title, parsed.metaDescription);

  const allowedBots = bots.filter((b) => b.status === "allowed").length;
  const partialBots = bots.filter((b) => b.status === "partial").length;
  const score = Math.round(
    (allowedBots / bots.length) * 50 +
      (partialBots / bots.length) * 25 +
      (llmsTxtFound ? 20 : 0) +
      (parsed.title ? 10 : 0) +
      (parsed.metaDescription ? 10 : 0) +
      (home.ok ? 10 : 0),
  );

  const technical: TechnicalChecks = {
    fetchedUrl: home.ok ? home.url : null,
    reachable: home.ok,
    title: parsed.title,
    metaDescription: parsed.metaDescription,
    siteName: parsed.siteName,
    robotsFound,
    llmsTxtFound,
    bots,
    links: parsed.links,
    generatedLlmsTxt: generateLlmsTxt({
      domain,
      brand,
      description: parsed.metaDescription,
      category,
      links: parsed.links,
    }),
    score: Math.min(100, score),
  };

  return { technical, category, brand };
}
