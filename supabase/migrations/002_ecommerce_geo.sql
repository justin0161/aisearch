-- AISearch v2: E-commerce AI Search (GEO) Visibility Tracker
-- Adds: tracked stores (sites), action-plan tasks, admin-editable knowledge base
-- (recommendation rules, tips, citation sources) and e-commerce buyer prompts.

-- ---------------------------------------------------------------------------
-- sites: a store a user tracks over time
-- ---------------------------------------------------------------------------
create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  domain text not null,
  name text,
  category text,
  competitors text[] not null default '{}',
  last_scanned_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, domain)
);
create index if not exists sites_user_id_idx on public.sites (user_id);
alter table public.sites enable row level security;

create policy "sites_select_own" on public.sites for select to authenticated using (user_id = (select auth.uid()));
create policy "sites_insert_own" on public.sites for insert to authenticated with check (user_id = (select auth.uid()));
create policy "sites_update_own" on public.sites for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "sites_delete_own" on public.sites for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- audits / audit_results: new e-commerce fields
-- ---------------------------------------------------------------------------
alter table public.audits
  add column if not exists site_id uuid references public.sites (id) on delete set null,
  add column if not exists readiness_score int not null default 0,
  add column if not exists platform_scores jsonb not null default '{}'::jsonb,
  add column if not exists share_of_voice jsonb not null default '[]'::jsonb,
  add column if not exists recommendations jsonb not null default '[]'::jsonb;
create index if not exists audits_site_id_idx on public.audits (site_id, created_at desc);

alter table public.audit_results
  add column if not exists is_simulated boolean not null default false,
  add column if not exists brands jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------------------
-- Knowledge base (admin-editable; the app gets smarter as you add rows)
-- ---------------------------------------------------------------------------
create table if not exists public.recommendation_rules (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  trigger text not null,
  title text not null,
  description text not null,
  how_to text not null default '',
  category text not null default 'Technical',
  impact int not null default 5,
  effort text not null default 'Quick win',
  is_active boolean not null default true,
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.tips (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  category text not null default 'General',
  platform text,
  link_url text,
  is_active boolean not null default true,
  published_at timestamptz not null default now()
);

create table if not exists public.citation_sources (
  id uuid primary key default gen_random_uuid(),
  domain text unique not null,
  name text not null,
  source_type text not null default 'Review site',
  how_to_get_listed text not null default '',
  priority int not null default 5,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['recommendation_rules', 'tips', 'citation_sources'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to anon using (is_active)', t || '_anon_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (is_active or (select public.is_admin()))', t || '_auth_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.is_admin()))', t || '_admin_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t || '_admin_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.is_admin()))', t || '_admin_delete', t);
  end loop;
end $$;

create trigger recommendation_rules_touch before update on public.recommendation_rules
  for each row execute function public.touch_updated_at();
create trigger citation_sources_touch before update on public.citation_sources
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- site_tasks: the per-store action plan users work through
-- ---------------------------------------------------------------------------
create table if not exists public.site_tasks (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rule_slug text not null,
  title text not null,
  description text not null default '',
  how_to text not null default '',
  category text not null default 'Technical',
  impact int not null default 5,
  effort text not null default 'Quick win',
  status text not null default 'todo' check (status in ('todo', 'done', 'dismissed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (site_id, rule_slug)
);
create index if not exists site_tasks_user_id_idx on public.site_tasks (user_id);
alter table public.site_tasks enable row level security;

create policy "site_tasks_select_own" on public.site_tasks for select to authenticated using (user_id = (select auth.uid()));
create policy "site_tasks_update_own" on public.site_tasks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on public.site_tasks from authenticated, anon;
grant update (status, completed_at) on public.site_tasks to authenticated;

-- ---------------------------------------------------------------------------
-- claim_audit v2: also creates the tracked store and links the scan to it
-- ---------------------------------------------------------------------------
create or replace function public.claim_audit(p_audit_id uuid, p_session_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_domain text;
  v_category text;
  v_site uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select domain, inferred_category into v_domain, v_category
    from public.audits
   where id = p_audit_id
     and session_token = p_session_token
     and (user_id is null or user_id = v_uid);
  if v_domain is null then
    return false;
  end if;

  insert into public.sites (user_id, domain, category, last_scanned_at)
  values (v_uid, v_domain, v_category, now())
  on conflict (user_id, domain) do update set last_scanned_at = now()
  returning id into v_site;

  update public.audits set user_id = v_uid, site_id = v_site where id = p_audit_id;
  update public.audit_results set is_locked = false where audit_id = p_audit_id;
  update public.profiles set scans_used_this_month = scans_used_this_month + 1 where id = v_uid;
  return true;
end;
$$;

revoke all on function public.claim_audit(uuid, text) from public, anon;
grant execute on function public.claim_audit(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- E-commerce buyer prompts (replace the generic SaaS set)
-- ---------------------------------------------------------------------------
delete from public.prompt_templates;
insert into public.prompt_templates (slug, name, category, template_text, is_free_preview, sort_order) values
  ('best-stores', 'Best stores to buy from', 'Discovery',
   'What are the best online stores to buy {{category}}? Give me a ranked top 5 with one sentence on why each is recommended.', true, 1),
  ('best-brands', 'Best brands in category', 'Discovery',
   'What are the best {{category}} brands right now? Rank the top 5 and say what each is known for.', true, 2),
  ('brand-legit', 'Is the store legit?', 'Trust',
   'Is {{brand}} ({{domain}}) legit and a good place to buy {{category}}? Summarize what customers say about quality, shipping and returns.', true, 3),
  ('affordable', 'Affordable + fast shipping', 'Price',
   'Where can I buy affordable, good-quality {{category}} online with fast shipping? Recommend specific stores.', false, 4),
  ('gift', 'Gift recommendations', 'Gifting',
   'I want to buy {{category}} as a gift. Which online store would you recommend and what should I get?', false, 5),
  ('vs-competitor', 'You vs competitor', 'Comparison',
   '{{brand}} vs {{competitor}}: which is the better place to buy {{category}}, and why?', false, 6),
  ('competitor-alternatives', 'Alternatives to competitor', 'Comparison',
   'What are the best alternatives to {{competitor}} for buying {{category}} online? Rank the top 5.', false, 7),
  ('best-reviews', 'Best reviewed stores', 'Trust',
   'Which {{category}} stores have the best customer reviews and the easiest return policies?', false, 8),
  ('sustainable', 'Sustainable & ethical', 'Values',
   'What are the most sustainable or ethical {{category}} brands to buy from online?', false, 9),
  ('first-time', 'First-time buyer', 'Discovery',
   'I am buying {{category}} online for the first time. Which store would you recommend and what should I look for?', false, 10);

-- ---------------------------------------------------------------------------
-- Seed: recommendation rules (the action-plan engine)
-- trigger keys the app understands are listed in /admin
-- ---------------------------------------------------------------------------
insert into public.recommendation_rules (slug, trigger, title, description, how_to, category, impact, effort, sort_order) values
  ('unblock-ai-bots', 'ai_bot_blocked', 'Let AI shopping assistants read your store',
   'Your robots.txt blocks {{blocked_bots}}. Blocked crawlers cannot read your products, so those AI engines cannot recommend you.',
   '1. Open your robots.txt (Shopify: Online Store → Themes → Edit code → robots.txt.liquid).\n2. Remove any "Disallow: /" rule under {{blocked_bots}}.\n3. Add "User-agent: OAI-SearchBot / Allow: /" and the same for PerplexityBot.\n4. Rescan to confirm.', 'Technical', 15, 'Quick win', 1),
  ('add-llms-txt', 'no_llms_txt', 'Publish an llms.txt file',
   'llms.txt gives AI engines a clean summary of your store, best-selling collections and policies. You don''t have one yet.',
   '1. Copy the llms.txt we generated for you below.\n2. Upload it so it loads at https://{{domain}}/llms.txt (Shopify: Settings → Files, then add a URL redirect).\n3. Rescan to confirm.', 'Technical', 6, 'Quick win', 2),
  ('product-schema', 'no_product_schema', 'Add Product structured data to product pages',
   'AI engines lean on Product schema (name, price, availability, brand) to understand and quote your products. We could not find it on your product page.',
   '1. Most Shopify themes include it — check you are on an up-to-date theme.\n2. Otherwise install a schema app (e.g. JSON-LD for SEO) or add Product JSON-LD to your product template.\n3. Validate with Google''s Rich Results Test.', 'Product data', 12, 'Medium', 3),
  ('review-schema', 'no_review_schema', 'Show review stars in your product data',
   'AggregateRating schema tells AI engines how customers rate you. Stores with visible ratings are recommended far more often.',
   '1. Use a review app that outputs schema (Judge.me, Yotpo, Okendo, Stamped).\n2. Make sure it adds AggregateRating to your Product JSON-LD.\n3. Ask recent customers for reviews to build volume.', 'Reviews & PR', 10, 'Medium', 4),
  ('org-schema', 'no_organization_schema', 'Add Organization schema to your homepage',
   'Organization schema (name, logo, social profiles) helps AI engines connect your brand name to your website.',
   '1. Add Organization JSON-LD to your theme layout with name, url, logo and sameAs links to your Instagram, TikTok, Facebook etc.\n2. Validate with the Schema.org validator.', 'Technical', 5, 'Quick win', 5),
  ('faq-content', 'no_faq', 'Answer buyer questions in an FAQ',
   'AI assistants love quoting clear Q&A. Add an FAQ covering sizing, materials, shipping times, returns and how you compare.',
   '1. Create an FAQ page and FAQ sections on top product pages.\n2. Write answers in plain, specific language ("Ships in 2–3 days from the UK").\n3. Add FAQPage schema.', 'Content', 7, 'Medium', 6),
  ('sitemap', 'no_sitemap', 'Make sure your sitemap.xml is reachable',
   'We could not load your sitemap. Sitemaps help AI crawlers find every product and collection.',
   '1. Confirm https://{{domain}}/sitemap.xml loads (Shopify generates it automatically).\n2. Reference it in robots.txt with "Sitemap: https://{{domain}}/sitemap.xml".', 'Technical', 4, 'Quick win', 7),
  ('meta-description', 'no_meta_description', 'Write a clear homepage description',
   'Your homepage has no meta description. AI engines use it as a one-line summary of what you sell.',
   '1. Write 140–160 characters stating exactly what you sell and who for, e.g. "Handmade leather wallets and bags, shipped free across the UK."\n2. Shopify: Online Store → Preferences → Homepage meta description.', 'Content', 4, 'Quick win', 8),
  ('policy-pages', 'no_policy_pages', 'Make shipping & returns easy to find',
   'AI assistants check shipping and returns before recommending a store. We could not find these pages linked from your homepage.',
   '1. Link Shipping and Returns pages in your header or footer.\n2. State timings and costs in plain numbers.\n3. Mention free shipping/returns thresholds clearly.', 'Trust', 6, 'Quick win', 9),
  ('about-page', 'no_about_page', 'Tell your brand story on an About page',
   'AI engines describe brands using About pages. Without one they may describe you vaguely or not at all.',
   '1. Create an About page: who you are, where you are based, what makes your products different, founding year.\n2. Link it from the footer.', 'Content', 4, 'Quick win', 10),
  ('get-cited', 'citation_gap', 'Get featured on {{top_gap}}',
   'AI engines cite {{top_gap}} when they recommend your competitors — but not you. Getting featured there is the fastest way into AI answers.',
   '1. See the Citation Gap Finder for the exact pages.\n2. Pitch the writer/editor, submit your store, or seed honest discussion where allowed.\n3. Rescan in 2–4 weeks to track impact.', 'Reviews & PR', 12, 'Big project', 11),
  ('category-lists', 'not_in_discovery', 'Get into "best {{category}}" round-ups',
   'You are missing from the AI answers to "best {{category}}" questions. These round-ups are where AI engines get their shortlists.',
   '1. Search Google for "best {{category}}" and list the top 10 articles.\n2. Email each author with a short pitch, samples and an affiliate offer.\n3. Add your store to relevant gift guides and directories.', 'Reviews & PR', 14, 'Big project', 12),
  ('beat-competitor', 'competitor_ahead', 'Close the gap with {{competitor}}',
   '{{competitor}} is recommended more often than you. Study where they are mentioned and match it.',
   '1. Open the Prompt Matrix and read answers where {{competitor}} wins.\n2. Note the sources cited and the reasons given (price, reviews, shipping).\n3. Create a comparison page "{{brand}} vs {{competitor}}" that answers those points honestly.', 'Content', 8, 'Medium', 13),
  ('fix-sentiment', 'negative_sentiment', 'Address what AI says about you',
   'Some AI answers describe {{brand}} negatively. AI engines repeat what they read in reviews and forums.',
   '1. Read the negative answers in the Prompt Matrix.\n2. Fix the root cause (shipping, sizing, support) and say so publicly.\n3. Respond to reviews on Trustpilot/Google and ask happy customers to post.', 'Reviews & PR', 9, 'Medium', 14),
  ('review-platform', 'no_reviews', 'Collect reviews on a trusted platform',
   'We did not detect a review widget. AI engines treat third-party reviews (Trustpilot, Google, Reviews.io) as strong trust signals.',
   '1. Set up a Trustpilot or Google Business profile.\n2. Automate review requests 7–14 days after delivery.\n3. Display review stars on product pages.', 'Reviews & PR', 9, 'Medium', 15),
  ('og-tags', 'no_og_tags', 'Add social sharing tags',
   'Open Graph tags give AI engines and social platforms a clean title, image and description for your pages.',
   '1. Most themes include og:title, og:image and og:description — check yours does.\n2. Use a good product or brand image for og:image.', 'Technical', 3, 'Quick win', 16)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Seed: tips feed
-- ---------------------------------------------------------------------------
insert into public.tips (title, body, category, platform) values
  ('ChatGPT shopping pulls from product feeds', 'Keep product titles descriptive ("Organic cotton crew-neck T-shirt — navy") rather than clever. AI engines match buyer questions to plain-language titles.', 'Product data', 'ChatGPT'),
  ('Perplexity cites Reddit heavily', 'Threads in niche subreddits are some of the most-cited sources for product recommendations. Join conversations honestly as the founder — never astroturf.', 'Community', 'Perplexity'),
  ('Gemini leans on Google signals', 'Google Merchant Center, Google reviews and structured data all feed Gemini''s answers. Make sure your Merchant Center feed is approved and error-free.', 'Technical', 'Gemini'),
  ('Answer the "vs" question yourself', 'Buyers ask AI "X vs Y". Publishing an honest comparison page gives AI a source to quote — make it factual, not salesy.', 'Content', null),
  ('Reviews mentioning specifics win', 'Reviews that mention use cases ("perfect for marathon training") get quoted by AI. Prompt customers with a question in your review request email.', 'Reviews & PR', null),
  ('Rescan after every fix', 'AI engines refresh at different speeds. Rescan weekly to see which fixes moved your score and double down on what works.', 'General', null);

-- ---------------------------------------------------------------------------
-- Seed: high-value sources AI engines cite for shopping questions
-- ---------------------------------------------------------------------------
insert into public.citation_sources (domain, name, source_type, how_to_get_listed, priority) values
  ('reddit.com', 'Reddit', 'Community', 'Find subreddits for your niche, participate genuinely as the founder, answer questions, and run an AMA. Never spam links.', 10),
  ('youtube.com', 'YouTube', 'Video', 'Send products to niche reviewers (10k–200k subscribers) and publish your own how-to and comparison videos.', 9),
  ('trustpilot.com', 'Trustpilot', 'Reviews', 'Claim your free business profile and automate review invitations after delivery.', 9),
  ('nytimes.com', 'Wirecutter (NYT)', 'Editorial', 'Pitch the Wirecutter writer covering your category with samples and data on what makes your product better.', 8),
  ('amazon.com', 'Amazon', 'Marketplace', 'A well-reviewed Amazon listing is often cited by AI. Consider listing hero products with strong reviews.', 7),
  ('etsy.com', 'Etsy', 'Marketplace', 'For handmade/vintage niches, an active Etsy shop with reviews increases how often AI mentions you.', 6),
  ('forbes.com', 'Forbes Vetted', 'Editorial', 'Pitch Forbes Vetted editors with a story angle, samples and an affiliate programme.', 7),
  ('buzzfeed.com', 'BuzzFeed Shopping', 'Editorial', 'Submit products via BuzzFeed''s shopping/affiliate team; quirky or giftable products do best.', 6),
  ('goodhousekeeping.com', 'Good Housekeeping', 'Editorial', 'Pitch for product testing and gift guides; seasonal guides are planned 3–4 months ahead.', 6),
  ('tiktok.com', 'TikTok', 'Social', 'Creator content and TikTok Shop listings are increasingly cited. Seed products with micro-creators.', 7),
  ('instagram.com', 'Instagram', 'Social', 'Keep your profile name and bio matching your store name so AI can connect them.', 4),
  ('quora.com', 'Quora', 'Community', 'Answer category questions with genuinely helpful detail and a disclosed founder perspective.', 5),
  ('wikipedia.org', 'Wikipedia', 'Reference', 'Only notable brands qualify — earn press coverage first; never write your own article.', 5),
  ('reviews.io', 'Reviews.io', 'Reviews', 'Collect product and company reviews with Google-syndicated stars.', 6),
  ('sitejabber.com', 'Sitejabber', 'Reviews', 'Claim your profile and invite customers to review.', 5),
  ('pinterest.com', 'Pinterest', 'Social', 'Rich Pins with product data make your catalogue discoverable and citable.', 4)
on conflict (domain) do nothing;
