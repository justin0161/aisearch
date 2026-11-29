export type FieldType = "text" | "textarea" | "number" | "bool" | "select";

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  wide?: boolean;
}

export interface TableConfig {
  table: "prompt_templates" | "recommendation_rules" | "tips" | "citation_sources";
  title: string;
  blurb: string;
  orderBy: string;
  titleKey: string;
  subtitleKey: string;
  fields: Field[];
  defaults: Record<string, unknown>;
}

export const TRIGGER_KEYS = [
  "always",
  "ai_bot_blocked",
  "no_llms_txt",
  "no_product_schema",
  "no_review_schema",
  "no_organization_schema",
  "no_faq",
  "no_sitemap",
  "no_meta_description",
  "no_policy_pages",
  "no_about_page",
  "no_reviews",
  "no_og_tags",
  "citation_gap",
  "not_in_discovery",
  "competitor_ahead",
  "negative_sentiment",
  "low_visibility",
  "platform_openai_zero",
  "platform_perplexity_zero",
  "platform_gemini_zero",
  "platform_claude_zero",
];

export const TABLES: Record<string, TableConfig> = {
  prompts: {
    table: "prompt_templates",
    title: "Buyer prompts",
    blurb: "The questions asked to every AI platform on every scan. Variables: {{brand}} {{domain}} {{category}} {{competitor}}. Prompts using {{competitor}} run after the top rival is discovered.",
    orderBy: "sort_order",
    titleKey: "name",
    subtitleKey: "template_text",
    defaults: { name: "", slug: "", category: "Discovery", template_text: "", is_free_preview: false, is_active: true, sort_order: 99 },
    fields: [
      { key: "name", label: "Name", type: "text" },
      { key: "slug", label: "Slug", type: "text" },
      { key: "category", label: "Category", type: "select", options: ["Discovery", "Trust", "Price", "Gifting", "Comparison", "Values", "Brand"] },
      { key: "template_text", label: "Prompt", type: "textarea", wide: true },
      { key: "sort_order", label: "Order", type: "number" },
      { key: "is_free_preview", label: "Free preview (before signup)", type: "bool" },
      { key: "is_active", label: "Active", type: "bool" },
    ],
  },
  rules: {
    table: "recommendation_rules",
    title: "Action-plan rules",
    blurb: "Each rule becomes a task when its trigger fires on a scan. Use {{brand}} {{domain}} {{category}} {{competitor}} {{blocked_bots}} {{top_gap}} in text.",
    orderBy: "sort_order",
    titleKey: "title",
    subtitleKey: "trigger",
    defaults: { slug: "", trigger: "always", title: "", description: "", how_to: "", category: "Technical", impact: 5, effort: "Quick win", is_active: true, sort_order: 99 },
    fields: [
      { key: "title", label: "Title", type: "text", wide: true },
      { key: "slug", label: "Slug", type: "text" },
      { key: "trigger", label: "Trigger", type: "select", options: TRIGGER_KEYS },
      { key: "category", label: "Category", type: "select", options: ["Technical", "Product data", "Content", "Reviews & PR", "Trust"] },
      { key: "description", label: "Why it matters", type: "textarea", wide: true },
      { key: "how_to", label: "How to fix (one step per line)", type: "textarea", wide: true },
      { key: "impact", label: "Impact (points)", type: "number" },
      { key: "effort", label: "Effort", type: "select", options: ["Quick win", "Medium", "Big project"] },
      { key: "sort_order", label: "Order", type: "number" },
      { key: "is_active", label: "Active", type: "bool" },
    ],
  },
  tips: {
    table: "tips",
    title: "Tips feed",
    blurb: "Fresh tips shown on every store dashboard. Add new ones as AI search changes — newest first.",
    orderBy: "published_at",
    titleKey: "title",
    subtitleKey: "body",
    defaults: { title: "", body: "", category: "General", platform: "", link_url: "", is_active: true },
    fields: [
      { key: "title", label: "Title", type: "text", wide: true },
      { key: "body", label: "Tip", type: "textarea", wide: true },
      { key: "category", label: "Category", type: "text" },
      { key: "platform", label: "Platform (optional)", type: "select", options: ["", "ChatGPT", "Perplexity", "Gemini", "Claude"] },
      { key: "link_url", label: "Link (optional)", type: "text" },
      { key: "is_active", label: "Active", type: "bool" },
    ],
  },
  sources: {
    table: "citation_sources",
    title: "Citation sources",
    blurb: "Sites AI engines cite for shopping answers, with how a store gets listed. Used to explain citation gaps and rank them by priority.",
    orderBy: "priority",
    titleKey: "name",
    subtitleKey: "domain",
    defaults: { domain: "", name: "", source_type: "Review site", how_to_get_listed: "", priority: 5, is_active: true },
    fields: [
      { key: "name", label: "Name", type: "text" },
      { key: "domain", label: "Domain", type: "text" },
      { key: "source_type", label: "Type", type: "select", options: ["Review site", "Reviews", "Editorial", "Community", "Marketplace", "Social", "Video", "Reference"] },
      { key: "priority", label: "Priority (1–10)", type: "number" },
      { key: "how_to_get_listed", label: "How to get listed", type: "textarea", wide: true },
      { key: "is_active", label: "Active", type: "bool" },
    ],
  },
};
