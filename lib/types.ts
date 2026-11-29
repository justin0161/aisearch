export type BotStatus = "allowed" | "blocked" | "partial";

export interface BotCheck {
  bot: string;
  owner: string;
  status: BotStatus;
  detail: string;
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
  score: number;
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
  session_token: string;
  domain: string;
  competitor_domain: string;
  inferred_category: string | null;
  brand_score: number;
  competitor_score: number;
  technical_checks: TechnicalChecks | Record<string, never>;
  citation_gaps: CitationGap[];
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
  providers: string[];
}
