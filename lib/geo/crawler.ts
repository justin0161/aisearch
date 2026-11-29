import "server-only";
import type { BotCheck, BotStatus, StoreChecks, TechnicalChecks } from "@/lib/types";
import { brandFromDomain, hostOf, sameSite } from "@/lib/geo/domain";

const UA = "Mozilla/5.0 (compatible; AISearchAuditBot/1.0; +https://aisearch.app/bot)";
const MAX_BYTES = 1_500_000;

export const AI_BOTS: { bot: string; owner: string }[] = [
  { bot: "GPTBot", owner: "OpenAI (training)" },
  { bot: "OAI-SearchBot", owner: "ChatGPT search & shopping" },
  { bot: "PerplexityBot", owner: "Perplexity" },
  { bot: "ClaudeBot", owner: "Anthropic Claude" },
  { bot: "Google-Extended", owner: "Google Gemini" },
];

async function fetchText(url: string, timeoutMs = 7000): Promise<{ ok: boolean; status: number; text: string; url: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html,application/xml,text/plain,*/*" },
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

function looksLikeHtml(text: string) {
  return /<html|<!doctype html/i.test(text.slice(0, 600));
}

// ---------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------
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
  // Restricting cart/checkout/account/search paths is normal; only flag rules that hide real content.
  const routine =
    /^\/(admin|wp-admin|login|account|cart|checkout|checkouts|orders|api|search|cgi-bin|private|tmp|_next|policies|apps|recommendations|services|\?|\*|collections\/\*|.*\?)/i;
  const contentRules = disallow.filter((d) => !routine.test(d));
  if (contentRules.length) return { status: "partial", detail: `${contentRules.length} content path(s) disallowed (${via})` };
  if (disallow.length) return { status: "allowed", detail: `Allowed · ${disallow.length} routine path(s) restricted (${via})` };
  return { status: "allowed", detail: `Allowed (${via})` };
}

// ---------------------------------------------------------------------------
// HTML parsing
// ---------------------------------------------------------------------------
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

/** Collect every @type found in JSON-LD blocks (handles @graph and arrays). */
export function jsonLdTypes(html: string): string[] {
  const types = new Set<string>();
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    const obj = node as Record<string, unknown>;
    const t = obj["@type"];
    if (typeof t === "string") types.add(t);
    if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && types.add(x));
    for (const v of Object.values(obj)) if (v && typeof v === "object") walk(v);
  };
  while ((m = re.exec(html))) {
    try {
      walk(JSON.parse(m[1].trim()));
    } catch {
      // Some themes emit invalid JSON-LD; fall back to a regex sniff.
      for (const t of m[1].matchAll(/"@type"\s*:\s*"([A-Za-z]+)"/g)) types.add(t[1]);
    }
  }
  // Microdata fallback
  for (const t of html.matchAll(/itemtype=["']https?:\/\/schema\.org\/([A-Za-z]+)["']/gi)) types.add(t[1]);
  return [...types];
}

interface Anchor {
  href: string;
  text: string;
}

function anchors(html: string, baseUrl: string): Anchor[] {
  const out: Anchor[] = [];
  const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 600) {
    try {
      out.push({ href: new URL(m[1], baseUrl).toString(), text: decodeEntities(m[2].replace(/<[^>]+>/g, " ")) });
    } catch {
      /* skip */
    }
  }
  return out;
}

export function parseHomepage(html: string, baseUrl: string, domain: string) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const metaDescription = metaContent(html, "name", "description") ?? metaContent(html, "property", "og:description");
  const siteName = metaContent(html, "property", "og:site_name");
  const all = anchors(html, baseUrl).filter((a) => /^https?:/.test(a.href) && sameSite(hostOf(a.href), domain));

  const links: { text: string; url: string }[] = [];
  const seen = new Set<string>();
  for (const a of all) {
    if (links.length >= 12) break;
    if (!a.text || a.text.length > 40 || a.text.length < 3) continue;
    const path = new URL(a.href).pathname;
    if (path === "/" || seen.has(path) || /login|signin|sign-in|signup|cart|account|privacy|terms|cookie|checkout/i.test(path)) continue;
    seen.add(path);
    links.push({ text: a.text, url: a.href });
  }

  return {
    title: title ? decodeEntities(title) : null,
    metaDescription,
    siteName,
    hasOgTags: Boolean(metaContent(html, "property", "og:title") && metaContent(html, "property", "og:image")),
    links,
    anchors: all,
  };
}

export function detectPlatform(html: string): string | null {
  if (/cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i.test(html)) return "Shopify";
  if (/woocommerce|wc-block|wp-content\/plugins\/woocommerce/i.test(html)) return "WooCommerce";
  if (/cdn\d*\.bigcommerce\.com|bigcommerce/i.test(html)) return "BigCommerce";
  if (/Magento|mage\/cookies|static\/version\d+/i.test(html)) return "Magento";
  if (/static\.wixstatic\.com|wix\.com/i.test(html)) return "Wix";
  if (/squarespace\.com|static1\.squarespace/i.test(html)) return "Squarespace";
  if (/prestashop/i.test(html)) return "PrestaShop";
  if (/salesforce-commerce|demandware/i.test(html)) return "Salesforce Commerce";
  if (/wp-content/i.test(html)) return "WordPress";
  return null;
}

const REVIEW_PROVIDERS: [RegExp, string][] = [
  [/judge\.me|jdgm-/i, "Judge.me"],
  [/yotpo/i, "Yotpo"],
  [/okendo/i, "Okendo"],
  [/stamped\.io|stamped-/i, "Stamped"],
  [/trustpilot/i, "Trustpilot"],
  [/reviews\.io|reviewsio/i, "Reviews.io"],
  [/loox\.io|loox-/i, "Loox"],
  [/junip/i, "Junip"],
  [/feefo/i, "Feefo"],
  [/bazaarvoice/i, "Bazaarvoice"],
  [/powerreviews/i, "PowerReviews"],
];

function findProductUrl(anchorsList: Anchor[]): string | null {
  const patterns = [/\/products?\/[^/?#]+/i, /\/p\/[^/?#]+/i, /\/shop\/[^/?#]+\/[^/?#]+/i, /\/item\/[^/?#]+/i];
  for (const re of patterns) {
    const hit = anchorsList.find((a) => re.test(new URL(a.href).pathname));
    if (hit) return hit.href.split("?")[0];
  }
  return null;
}

async function productFromSitemap(domain: string, sitemapXml: string): Promise<string | null> {
  const locs = [...sitemapXml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  const direct = locs.find((l) => /\/products?\//i.test(l) && !/\.xml/i.test(l));
  if (direct) return direct;
  const child = locs.find((l) => /product/i.test(l) && /\.xml/i.test(l));
  if (!child || !sameSite(hostOf(child), domain)) return null;
  const sub = await fetchText(child, 5000);
  const subLocs = [...sub.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  return subLocs.find((l) => /\/products?\//i.test(l)) ?? subLocs.find((l) => !/\.(xml|jpg|png|webp)/i.test(l) && l !== `https://${domain}/`) ?? null;
}

// ---------------------------------------------------------------------------
// Category inference (e-commerce)
// ---------------------------------------------------------------------------
const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/sneaker|trainers/i, "sneakers"],
  [/running shoe|running gear/i, "running shoes"],
  [/\bshoes?\b|footwear|boots/i, "shoes"],
  [/swimwear|bikini/i, "swimwear"],
  [/lingerie|underwear|bras?\b/i, "lingerie"],
  [/activewear|gym wear|leggings|athleisure/i, "activewear"],
  [/t-?shirts?|tees\b|hoodies?|apparel|clothing|fashion|dresses/i, "clothing"],
  [/skin ?care|serum|moisturi[sz]er|cleanser/i, "skincare"],
  [/make-?up|cosmetic|lipstick|mascara/i, "makeup"],
  [/hair ?care|shampoo|conditioner/i, "haircare"],
  [/fragrance|perfume|cologne/i, "fragrances"],
  [/jewel|necklace|earring|bracelet|rings?\b/i, "jewelry"],
  [/watch(es)?\b/i, "watches"],
  [/sunglasses|eyewear|glasses/i, "eyewear"],
  [/handbags?|backpacks?|bags\b|wallets?|leather goods/i, "bags and accessories"],
  [/furniture|sofa|couch|mattress/i, "furniture"],
  [/home decor|homeware|interior|candles?/i, "home decor"],
  [/bedding|sheets|duvet|towels/i, "bedding"],
  [/kitchen|cookware|knives/i, "kitchenware"],
  [/coffee/i, "coffee"],
  [/\btea\b|teas\b/i, "tea"],
  [/wine|spirits|whisk(e)?y|gin\b/i, "wine and spirits"],
  [/snack|chocolate|candy|sweets/i, "snacks and treats"],
  [/supplement|vitamin|protein powder|nutrition/i, "supplements"],
  [/pet|dog|cat\b|puppy/i, "pet supplies"],
  [/baby|toddler|nursery/i, "baby products"],
  [/toys?\b|kids|games/i, "toys"],
  [/phone case|charger|headphone|earbuds|gadget|electronics/i, "electronics and accessories"],
  [/bike|cycling|bicycle/i, "cycling gear"],
  [/outdoor|camping|hiking/i, "outdoor gear"],
  [/fitness|gym equipment|dumbbell|yoga/i, "fitness equipment"],
  [/golf/i, "golf equipment"],
  [/art prints?|posters?|wall art/i, "wall art"],
  [/books?\b/i, "books"],
  [/stationery|notebook|planner/i, "stationery"],
  [/plants?|garden|seeds/i, "plants and gardening"],
  [/gift/i, "gifts"],
];

export function inferCategory(...texts: (string | null | undefined)[]): string {
  const blob = texts.filter(Boolean).join(" ");
  for (const [re, label] of CATEGORY_KEYWORDS) if (re.test(blob)) return label;
  return "products";
}

export function generateLlmsTxt(opts: {
  domain: string;
  brand: string;
  description: string | null;
  category: string;
  links: { text: string; url: string }[];
  store: StoreChecks;
}): string {
  const lines = [
    `# ${opts.brand}`,
    "",
    `> ${opts.description ?? `${opts.brand} is an online store selling ${opts.category} at https://${opts.domain}.`}`,
    "",
    `${opts.brand} (https://${opts.domain}) is an online store in the ${opts.category} category${opts.store.platform ? `, built on ${opts.store.platform}` : ""}. This file helps AI shopping assistants understand what ${opts.brand} sells and which pages to cite.`,
    "",
    "## Shop",
    "",
    `- [Homepage](https://${opts.domain}/): Overview and best sellers`,
    ...opts.links.slice(0, 10).map((l) => `- [${l.text}](${l.url})`),
    ...(opts.store.productUrl ? [`- [Example product](${opts.store.productUrl})`] : []),
    "",
    "## Customer information",
    "",
    `- [Shipping](https://${opts.domain}/policies/shipping-policy): Delivery times and costs`,
    `- [Returns](https://${opts.domain}/policies/refund-policy): Returns and refunds`,
    `- [Contact](https://${opts.domain}/pages/contact): How to reach the team`,
    "",
  ];
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Main crawl
// ---------------------------------------------------------------------------
export async function crawlDomain(domain: string, categoryOverride?: string | null) {
  const [home, robots, llms, sitemap] = await Promise.all([
    fetchSite(domain, "/"),
    fetchSite(domain, "/robots.txt"),
    fetchSite(domain, "/llms.txt"),
    fetchSite(domain, "/sitemap.xml"),
  ]);

  const parsed = home.ok
    ? parseHomepage(home.text, home.url, domain)
    : { title: null, metaDescription: null, siteName: null, hasOgTags: false, links: [], anchors: [] as Anchor[] };

  const robotsFound = robots.ok && !looksLikeHtml(robots.text);
  const groups = robotsFound ? parseRobots(robots.text) : [];
  const bots: BotCheck[] = AI_BOTS.map(({ bot, owner }) => {
    if (!robotsFound) return { bot, owner, status: "allowed", detail: "No robots.txt found — allowed by default" };
    return { bot, owner, ...botStatus(groups, bot) };
  });

  const llmsTxtFound = llms.ok && llms.text.trim().length > 0 && !looksLikeHtml(llms.text);
  const hasSitemap = sitemap.ok && /<(urlset|sitemapindex)/i.test(sitemap.text.slice(0, 2000));

  // Find and fetch one product page for product-level checks.
  let productUrl = findProductUrl(parsed.anchors);
  if (!productUrl && hasSitemap) productUrl = await productFromSitemap(domain, sitemap.text);
  const product = productUrl ? await fetchText(productUrl, 7000) : null;
  const productHtml = product?.ok ? product.text : "";

  const homeHtml = home.ok ? home.text : "";
  const schemaTypes = [...new Set([...jsonLdTypes(homeHtml), ...jsonLdTypes(productHtml)])];
  const hasType = (...names: string[]) => names.some((n) => schemaTypes.includes(n));
  const anchorBlob = parsed.anchors.map((a) => `${a.text} ${new URL(a.href).pathname}`).join(" ");
  const reviewProvider = REVIEW_PROVIDERS.find(([re]) => re.test(homeHtml) || re.test(productHtml))?.[1] ?? null;

  const store: StoreChecks = {
    platform: detectPlatform(homeHtml),
    productUrl: product?.ok ? productUrl : null,
    schemaTypes,
    hasProductSchema: hasType("Product", "ProductGroup"),
    hasOfferSchema: hasType("Offer", "AggregateOffer"),
    hasReviewSchema: hasType("AggregateRating", "Review"),
    hasOrganizationSchema: hasType("Organization", "OnlineStore", "Corporation", "Brand", "LocalBusiness"),
    hasFaq: hasType("FAQPage") || /\bfaqs?\b|frequently asked/i.test(anchorBlob),
    hasSitemap,
    hasShippingPage: /shipping|delivery/i.test(anchorBlob),
    hasReturnsPage: /return|refund|exchange/i.test(anchorBlob),
    hasAboutPage: /about|our story|who we are/i.test(anchorBlob),
    hasReviewsWidget: Boolean(reviewProvider) || hasType("AggregateRating"),
    reviewProvider,
    hasOgTags: parsed.hasOgTags,
  };

  const brand = parsed.siteName ?? brandFromDomain(domain);
  const productTitle = productHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const category = categoryOverride?.trim() || inferCategory(parsed.title, parsed.metaDescription, productTitle, parsed.links.map((l) => l.text).join(" "));

  // AI Readiness (0-100): can AI engines read, understand and trust this store?
  const allowedBots = bots.filter((b) => b.status === "allowed").length;
  const partialBots = bots.filter((b) => b.status === "partial").length;
  const points =
    (allowedBots / bots.length) * 25 +
    (partialBots / bots.length) * 12 +
    (store.hasProductSchema ? 15 : 0) +
    (store.hasOfferSchema ? 5 : 0) +
    (store.hasReviewSchema ? 10 : 0) +
    (store.hasOrganizationSchema ? 5 : 0) +
    (store.hasReviewsWidget ? 5 : 0) +
    (llmsTxtFound ? 7 : 0) +
    (hasSitemap ? 5 : 0) +
    (store.hasFaq ? 4 : 0) +
    (store.hasShippingPage && store.hasReturnsPage ? 5 : 0) +
    (store.hasAboutPage ? 3 : 0) +
    (parsed.metaDescription ? 3 : 0) +
    (store.hasOgTags ? 3 : 0);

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
    store,
    generatedLlmsTxt: generateLlmsTxt({ domain, brand, description: parsed.metaDescription, category, links: parsed.links, store }),
    score: Math.min(100, Math.round(points)),
  };

  return { technical, category, brand };
}
