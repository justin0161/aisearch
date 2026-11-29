-- AISearch: AI Search Visibility (GEO) Audit — initial schema
-- Tables: profiles, prompt_templates, audits, audit_results
-- Plus: new-user trigger, admin helper, anonymous-preview RLS, claim_audit RPC, seed prompts.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  plan text not null default 'free',
  scans_used_this_month int not null default 0,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Users may only change cosmetic columns; plan / is_admin / usage are server-managed.
revoke update on public.profiles from authenticated, anon;
grant update (full_name, avatar_url) on public.profiles to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Admin check used by RLS (security definer avoids recursive RLS on profiles).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_admin from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

-- ---------------------------------------------------------------------------
-- prompt_templates (editable audit prompts — never hardcoded in the app)
-- ---------------------------------------------------------------------------
create table if not exists public.prompt_templates (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  category text not null,
  template_text text not null,
  is_free_preview boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.prompt_templates enable row level security;

create policy "prompt_templates_public_read_active" on public.prompt_templates
  for select to anon, authenticated using (is_active or (select public.is_admin()));

create policy "prompt_templates_admin_insert" on public.prompt_templates
  for insert to authenticated with check ((select public.is_admin()));

create policy "prompt_templates_admin_update" on public.prompt_templates
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "prompt_templates_admin_delete" on public.prompt_templates
  for delete to authenticated using ((select public.is_admin()));

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists prompt_templates_touch on public.prompt_templates;
create trigger prompt_templates_touch
  before update on public.prompt_templates
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- audits
-- ---------------------------------------------------------------------------
create table if not exists public.audits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  session_token text not null,
  domain text not null,
  competitor_domain text not null,
  inferred_category text,
  brand_score int not null default 0,
  competitor_score int not null default 0,
  technical_checks jsonb not null default '{}'::jsonb,
  citation_gaps jsonb not null default '[]'::jsonb,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists audits_user_id_idx on public.audits (user_id);
create index if not exists audits_domain_pair_idx on public.audits (domain, competitor_domain, created_at desc);

alter table public.audits enable row level security;

-- Anonymous preview: the browser sends its session token in the `x-session-token` header.
create or replace function public.request_session_token()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-session-token',
    ''
  );
$$;

create policy "audits_select_owner_or_token" on public.audits
  for select to anon, authenticated
  using (
    (user_id is not null and user_id = (select auth.uid()))
    or (session_token <> '' and session_token = (select public.request_session_token()))
  );

create policy "audits_update_owner" on public.audits
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "audits_delete_owner" on public.audits
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- audit_results
-- ---------------------------------------------------------------------------
create table if not exists public.audit_results (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid references public.audits (id) on delete cascade,
  prompt_template_id uuid references public.prompt_templates (id) on delete set null,
  rendered_prompt text not null,
  provider text not null,
  response_text text not null,
  brand_mentioned boolean not null default false,
  brand_rank int,
  competitor_mentioned boolean not null default false,
  sentiment text not null default 'neutral',
  citations jsonb not null default '[]'::jsonb,
  is_locked boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists audit_results_audit_id_idx on public.audit_results (audit_id);
create index if not exists audit_results_prompt_template_id_idx on public.audit_results (prompt_template_id);

alter table public.audit_results enable row level security;

-- Owners see everything; anonymous token holders see only unlocked (free preview) rows.
create policy "audit_results_select_owner_or_preview" on public.audit_results
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.audits a
      where a.id = audit_results.audit_id
        and (
          (a.user_id is not null and a.user_id = (select auth.uid()))
          or (
            not audit_results.is_locked
            and a.session_token <> ''
            and a.session_token = (select public.request_session_token())
          )
        )
    )
  );

-- ---------------------------------------------------------------------------
-- claim_audit: attach an anonymous scan to the signed-in user and unlock it
-- ---------------------------------------------------------------------------
create or replace function public.claim_audit(p_audit_id uuid, p_session_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_claimed int;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  update public.audits
     set user_id = v_uid
   where id = p_audit_id
     and session_token = p_session_token
     and (user_id is null or user_id = v_uid);
  get diagnostics v_claimed = row_count;

  if v_claimed = 0 then
    return false;
  end if;

  update public.audit_results set is_locked = false where audit_id = p_audit_id;
  update public.profiles
     set scans_used_this_month = scans_used_this_month + 1
   where id = v_uid;
  return true;
end;
$$;

revoke all on function public.claim_audit(uuid, text) from public, anon;
grant execute on function public.claim_audit(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Seed: 10 high-intent buyer prompts (first 3 are the free anonymous preview)
-- ---------------------------------------------------------------------------
insert into public.prompt_templates (slug, name, category, template_text, is_free_preview, sort_order) values
  ('best-in-category', 'Best tools in category', 'Discovery',
   'What are the best {{category}} tools right now? Give me a ranked top-5 list with one sentence on why each is recommended.', true, 1),
  ('brand-vs-competitor', 'Brand vs competitor', 'Comparison',
   '{{brand}} ({{domain}}) vs {{competitor}}: which one should a growing team choose, and why? Be specific about strengths and weaknesses.', true, 2),
  ('competitor-alternatives', 'Alternatives to competitor', 'Alternatives',
   'What are the best alternatives to {{competitor}} for {{category}}? Rank the top 5 options.', true, 3),
  ('best-for-startups', 'Best for startups', 'Discovery',
   'I run an early-stage startup with a small budget. Which {{category}} tool would you recommend and why?', false, 4),
  ('brand-trust', 'Is the brand trustworthy?', 'Trust',
   'Is {{brand}} ({{domain}}) legit and worth paying for? Summarize what customers and reviewers say.', false, 5),
  ('enterprise-choice', 'Enterprise choice', 'Discovery',
   'Which {{category}} platforms do enterprise companies trust most? List the leaders and explain why.', false, 6),
  ('community-recommendations', 'Community recommendations', 'Social proof',
   'Which {{category}} tools do people on Reddit, G2 and other review sites recommend most often?', false, 7),
  ('best-value', 'Best value for money', 'Pricing',
   'Which {{category}} tools offer the best value for money? Rank them and mention pricing where you can.', false, 8),
  ('switch-from-competitor', 'Switching from competitor', 'Alternatives',
   'I''m unhappy with {{competitor}}. What should I switch to for {{category}}, and why?', false, 9),
  ('brand-overview', 'Brand overview', 'Brand',
   'What is {{brand}} and who is it best for? How does it compare with other {{category}} options?', false, 10)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Hardening (security advisor): trigger fn not callable via API; is_admin not callable by anon
-- ---------------------------------------------------------------------------
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop policy if exists "prompt_templates_public_read_active" on public.prompt_templates;
create policy "prompt_templates_anon_read_active" on public.prompt_templates
  for select to anon using (is_active);
create policy "prompt_templates_auth_read" on public.prompt_templates
  for select to authenticated using (is_active or (select public.is_admin()));

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
