# AISearch — the Moz for AI Search

Free, zero-login AI Search Visibility (GEO) audit: see how ChatGPT, Perplexity and Gemini rank your brand against a competitor, find citation gaps, check AI-crawler access and generate an `llms.txt`.

## Stack
Next.js 15 (App Router, TypeScript, Tailwind v4) · Supabase (Postgres, Auth, RLS) · Vercel

## Key paths
| Path | What |
|---|---|
| `/` | Hero scanner → 3 free prompt results, blurred rest, signup gate |
| `/auth/callback` | Exchanges the auth code, claims the anonymous scan, → `/dashboard?auditId=…` |
| `/dashboard` | Score breakdown, Prompt Matrix, Citation Gaps, Technical GEO, llms.txt studio, share link |
| `/share/[id]` + `/api/og` | Public scorecard + social image |
| `/admin/prompts` | Edit / reorder / toggle / test prompts (requires `profiles.is_admin = true`) |
| `lib/geo/*` | Crawler, prompt engine, AI providers, scoring |
| `supabase/migrations/001_geo_audit_init.sql` | Full schema, RLS, triggers, `claim_audit` RPC, seed prompts |

## Prompts live in Supabase
All audit prompts are rows in `prompt_templates` — edit them in `/admin/prompts` or SQL; no deploy needed.
Variables: `{{brand}}`, `{{domain}}`, `{{competitor}}`, `{{category}}`.

## Environment
See `.env.example`. With no AI keys set, scans use a deterministic demo engine (clearly labelled).
