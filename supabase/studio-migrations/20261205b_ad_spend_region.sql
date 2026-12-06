-- Applied to clarendon-studio 2026-12-05 as migration ad_spend_region.
-- Ad results by country and by region (state / province / UK nation), from the
-- ad platforms' own reports only (FEAT-CLA-041 follow-up).
-- One row per platform × day × campaign × country × region.
--   region_code = ''  → the whole-country row (the platform's country breakdown;
--                       it carries installs even where the region report can't).
--   region_code <> '' → one region: a slug of the platform's own region name
--                       ("california", "england") or, for Apple, its admin-area
--                       code ("ca"). The geo API maps it onto the map shapes
--                       (src/lib/ads/regionMatch.ts).
-- country is ISO-3166 alpha-2, upper case; 'ZZ' = the platform gave no country.
create table if not exists public.ad_spend_region (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  day date not null,
  app_slug text,
  platform text not null check (platform = any (array['tiktok'::text, 'meta'::text, 'apple'::text])),
  campaign_id text not null,
  country text not null,
  region_code text not null default '',
  region_name text,
  spend_cents bigint not null default 0,
  impressions integer not null default 0,
  clicks integer not null default 0,
  installs integer not null default 0,
  synced_at timestamptz not null default now(),
  constraint ad_spend_region_key unique (platform, day, campaign_id, country, region_code)
);
create index if not exists ad_spend_region_app_country_idx on public.ad_spend_region (owner_id, app_slug, country);
alter table public.ad_spend_region enable row level security;
create policy aal2_required on public.ad_spend_region as restrictive for all to authenticated
  using ((( select auth.jwt() as jwt) ->> 'aal'::text) = 'aal2'::text)
  with check ((( select auth.jwt() as jwt) ->> 'aal'::text) = 'aal2'::text);
create policy ad_spend_region_member on public.ad_spend_region for all to authenticated
  using (is_studio_member()) with check (is_studio_member());

-- Totals per country × region × platform, all time and last 30 days, for the
-- country screen (/api/analytics/geo). p_app null = every app.
create or replace function public.ad_region_totals(p_owner uuid, p_app text default null, p_country text default null)
returns table (country text, region_code text, region_name text, platform text,
               spend_cents bigint, impressions bigint, clicks bigint, installs bigint,
               spend_cents_30d bigint, installs_30d bigint, first_day date, last_day date)
language sql stable security invoker set search_path = public as $$
  select r.country, r.region_code, max(r.region_name), r.platform,
         sum(r.spend_cents)::bigint, sum(r.impressions)::bigint, sum(r.clicks)::bigint, sum(r.installs)::bigint,
         coalesce(sum(r.spend_cents) filter (where r.day >= current_date - 30), 0)::bigint,
         coalesce(sum(r.installs) filter (where r.day >= current_date - 30), 0)::bigint,
         min(r.day), max(r.day)
  from public.ad_spend_region r
  where r.owner_id = p_owner
    and (p_app is null or r.app_slug = p_app)
    and (p_country is null or r.country = upper(p_country))
  group by r.country, r.region_code, r.platform
$$;
revoke all on function public.ad_region_totals(uuid, text, text) from public, anon;
grant execute on function public.ad_region_totals(uuid, text, text) to authenticated, service_role;

-- Applied 2026-12-05 as migration ad_spend_region_grants: the same table
-- privileges as ad_spend (RLS still gates `authenticated`; anon gets nothing).
grant select, insert, update, delete on public.ad_spend_region to authenticated, service_role;
