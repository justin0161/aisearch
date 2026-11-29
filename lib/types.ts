export type BotStatus = "allowed" | "blocked" | "partial";

export interface BotCheck {
  bot: string;
  owner: string;
  status: BotStatus;
  detail: string;
}

export interface StoreChecks {
  platform: string | null;
  productUrl: string | null;
  schemaTypes: string[];
  hasProductSchema: boolean;
  hasOfferSchema: boolean;
  hasReviewSchema: boolean;
  hasOrganizationSchema: boolean;
  hasFaq: boolean;
  hasSitemap: boolean;
  hasShippingPage: boolean;
  hasReturnsPage: boolean;
  hasAboutPage: boolean;
  hasReviewsWidget: boolean;
  reviewProvider: string | null;
  hasOgTags: boolean;
}

export interface TechnicalChecks {
  fetchedUrl: string | null;
  reachable: boolean;
  title: string | null;
  metaDescription: string | null;
  siteName: string | null;
  robotsFound: boolean;
  llmsTxtFound: boolean;
  bots: BotCheck[];
  links: { text: string; url: string }[];
  generatedLlmsTxt: string;
  store: StoreChecks;
  score: number;
  brandName?: string;
  competitorName?: string;
  demoMode?: boolean;
  providerErrors?: string[];
}

export interface Citation {
  url: string;
  domain: string;
  title?: string;
}

export interface CitationGap {
  domain: string;
  count: number;
  prompts: string[];
  exampleUrl: string;
  sourceName?: string;
  sourceType?: string;
  howTo?: string;
}

export interface ShareOfVoiceEntry {
  name: string;
  mentions: number;
  share: number; // 0-100
  avgRank: number | null;
  isYou: boolean;
}

export interface PlatformScore {
  provider: string;
  label: string;
  score: number;
  mentioned: number;
  total: number;
  simulated: boolean;
}

export interface Recommendation {
  slug: string;
  title: string;
  description: string;
  how_to: string;
  category: string;
  impact: number;
  effort: string;
}

export interface PromptTemplate {
  id: string;
  slug: string;
  name: string;
  category: string;
  template_text: string;
  is_free_preview: boolean;
  is_active: boolean;
  sort_order: number;
  updated_at: string;
}

export interface AuditRow {
  id: string;
  user_id: string | null;
  site_id: string | null;
  session_token: string;
  domain: string;
  competitor_domain: string;
  inferred_category: string | null;
  brand_score: number;
  competitor_score: number;
  readiness_score: number;
  technical_checks: TechnicalChecks;
  citation_gaps: CitationGap[];
  platform_scores: Record<string, PlatformScore>;
  share_of_voice: ShareOfVoiceEntry[];
  recommendations: Recommendation[];
  status: string;
  created_at: string;
}

export interface AuditResultRow {
  id: string;
  audit_id: string;
  prompt_template_id: string | null;
  rendered_prompt: string;
  provider: string;
  response_text: string;
  brand_mentioned: boolean;
  brand_rank: number | null;
  competitor_mentioned: boolean;
  sentiment: "positive" | "neutral" | "negative";
  citations: Citation[];
  brands: string[];
  is_simulated: boolean;
  is_locked: boolean;
  created_at: string;
}

/** What the browser receives: locked rows have their transcript removed server-side. */
export interface PublicAuditResult extends Omit<AuditResultRow, "response_text" | "citations"> {
  response_text: string | null;
  citations: Citation[] | null;
  prompt_name: string | null;
  prompt_category: string | null;
  sort_order: number;
}

export interface PublicAudit {
  audit: Omit<AuditRow, "session_token">;
  results: PublicAuditResult[];
  unlocked: boolean;
  demoMode: boolean;
  totals: { gaps: number; recommendations: number; prompts: number };
}

export interface SiteTask {
  id: string;
  site_id: string;
  rule_slug: string;
  title: string;
  description: string;
  how_to: string;
  category: string;
  impact: number;
  effort: string;
  status: "todo" | "done" | "dismissed";
  created_at: string;
  completed_at: string | null;
}
