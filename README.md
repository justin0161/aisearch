# AISearch — the Moz for AI shopping search

E-commerce AI Search (GEO) visibility tracker. Type a store URL and see how ChatGPT, Perplexity, Gemini and Claude recommend it, who they recommend instead, citation gaps, AI-readiness of product data, and a self-updating action plan. Stores are re-scanned weekly.

## Stack
Next.js 15 (App Router, TypeScript, Tailwind v4) · Supabase (Postgres, Auth, RLS) · Vercel

## Key paths
| Path | What |
|---|---|
| `/` | Hero scanner → 3 free prompt results, blurred rest, signup gate |
| `/auth/callback` | Exchanges the auth code, claims the anonymous scan, → `/dashboard?auditId=…` |
| `/dashboard` | Score breakdown, Prompt Matrix, Citation Gaps, Technical GEO, llms.txt studio, share link |
| `/share/[id]` + `/api/og` | Public scorecard + social image |
| `/dashboard/[siteId]` | Tracked store: score history, action plan, tips, rescans, settings |
| `/admin` | Knowledge base: prompts, action-plan rules, tips, citation sources, stats (`profiles.is_admin = true`) |
| `/api/cron/rescan` | Daily Vercel cron; rescans stores older than 7 days (needs `CRON_SECRET`) |
| `lib/geo/*` | Crawler, prompt engine, AI providers, scoring |
| `supabase/migrations/*.sql` | Schema, RLS, triggers, `claim_audit` RPC, seed prompts/rules/tips/sources |

## Prompts live in Supabase
All audit prompts are rows in `prompt_templates` — edit them in `/admin/prompts` or SQL; no deploy needed.
Variables: `{{brand}}`, `{{domain}}`, `{{competitor}}`, `{{category}}`.

## Environment
See `.env.example`. With no AI keys set, scans use a deterministic demo engine (clearly labelled).
