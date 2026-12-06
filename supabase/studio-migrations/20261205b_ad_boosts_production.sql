-- Money: count ad buys no API reports, and show ad production (2026-12-05)
--
-- Until now every ledger transaction with schedule_c 'advertising' was left out
-- of the P&L, on the theory that ad_spend (TikTok / Meta / Apple Ads API sync)
-- already holds it. That is only true for card payments to an ad platform. Two
-- kinds of advertising rows were never counted anywhere:
--
--   boost       an ad bought inside an app through the App Store / Google Play
--               ("Meta ads (via App Store)", "TikTok Promote (via App Store)").
--               No ads API reports these.
--   production  tools that make the ads (Creatify, Runway, …).
--
-- ad_tx_kind(merchant) sorts an advertising row into boost / platform /
-- production. 'platform' rows (TikTok for Business, Meta, Apple Ads, Google
-- Ads card payments) stay out: that spend is in ad_spend, and the nightly
-- reconciliation in /api/cron/ad-spend checks it against each platform's
-- lifetime total.
--
-- v_app_pnl_monthly keeps its columns and gains two at the end:
--   ad_spend_cents       now platforms + in-app boosts
--   boost_cents          the in-app boost part of ad_spend_cents
--   ad_production_cents  ad production, subtracted from profit as its own line
-- Rows with no app are shared out by the month's allocation, like shared costs.
--
-- v_ad_extras lists the boost and production rows one by one (Money → Ads).

create or replace function public.ad_tx_kind(merchant text) returns text
language sql immutable as $$
  select case
    when m ~ '(via app store|via google play|in-app|\mpromote\M|\mboost)' then 'boost'
    when m ~ '(tiktok|\mmeta\M|facebook|instagram|apple ads|search ads|google ads|snapchat|reddit ads|pinterest ads|\mx ads\M|twitter ads)' then 'platform'
    else 'production'
  end
  from (select lower(coalesce(merchant, '')) as m) s
$$;

create or replace view public.v_ad_extras with (security_invoker = true) as
  select t.owner_id, t.id, t.posted_on, t.app_slug, public.ad_tx_kind(t.merchant) as kind, t.merchant, t.amount_cents
  from public.transactions t
  where t.scope = 'studio' and t.status = 'business' and t.schedule_c = 'advertising'
    and public.ad_tx_kind(t.merchant) in ('boost', 'production');

create or replace view public.v_app_pnl_monthly with (security_invoker = true) as
with tx as (
  -- Every business transaction that counts, tagged cost / boost / production.
  select t.*,
    case when coalesce(t.schedule_c, '') <> 'advertising' then 'cost' else public.ad_tx_kind(t.merchant) end as kind
  from public.transactions t
  where t.scope = 'studio' and t.status = 'business'
), cost_tx as (
  select x.owner_id, x.m, x.app_slug, x.kind, sum(x.c) as c
  from (
    select t.owner_id, date_trunc('month', t.posted_on::timestamptz)::date as m, t.app_slug, t.kind, t.amount_cents::numeric as c
    from tx t
    where t.kind <> 'platform' and t.split_apps is null
      and not exists (select 1 from public.transaction_splits s where s.transaction_id = t.id)
    union all
    select t.owner_id, date_trunc('month', t.posted_on::timestamptz)::date, s.slug, t.kind, t.amount_cents::numeric / cardinality(t.split_apps)::numeric
    from tx t cross join lateral unnest(t.split_apps) s(slug)
    where t.kind <> 'platform' and t.split_apps is not null
      and not exists (select 1 from public.transaction_splits sp where sp.transaction_id = t.id)
    union all
    select t.owner_id, date_trunc('month', t.posted_on::timestamptz)::date, sp.app_slug, t.kind, t.amount_cents::numeric * sp.share
    from tx t join public.transaction_splits sp on sp.transaction_id = t.id
    where t.kind <> 'platform'
  ) x
  group by x.owner_id, x.m, x.app_slug, x.kind
), rev as (
  select owner_id, date_trunc('month', period::timestamptz)::date as m, app_slug, sum(proceeds_cents) as proceeds
  from public.revenue
  where app_slug is not null and not is_test
  group by 1, 2, 3
), ads as (
  select owner_id, date_trunc('month', day::timestamptz)::date as m, app_slug, sum(spend_cents) as spend
  from public.ad_spend
  where app_slug is not null
  group by 1, 2, 3
), months as (
  select owner_id, m from cost_tx union select owner_id, m from rev union select owner_id, m from ads
), real_apps as (
  select slug from public.apps where slug <> 'studio'
), grid as (
  select mo.owner_id, mo.m, a.slug as app_slug from months mo cross join public.apps a
), shares as (
  select g.owner_id, g.m, g.app_slug,
    case
      when exists (select 1 from public.allocations al where al.owner_id = g.owner_id and al.month = g.m)
        then coalesce((select al.share from public.allocations al where al.owner_id = g.owner_id and al.month = g.m and al.app_slug = g.app_slug), 0::numeric)
      when g.app_slug = 'studio' then 0::numeric
      else 1.0 / (select count(*) from real_apps)::numeric
    end as share
  from grid g
), pnl as (
  select g.owner_id, g.m as month, g.app_slug,
    coalesce(r.proceeds, 0)::bigint as revenue_cents,
    coalesce(d.c, 0)::bigint as direct_cost_cents,
    round(coalesce(s.c, 0) * sh.share)::bigint as allocated_cost_cents,
    coalesce(ad.spend, 0)::bigint as platform_spend_cents,
    (round(coalesce(bd.c, 0)) + round(coalesce(bs.c, 0) * sh.share))::bigint as boost_cents,
    (round(coalesce(pd.c, 0)) + round(coalesce(ps.c, 0) * sh.share))::bigint as ad_production_cents
  from grid g
    join shares sh on sh.owner_id = g.owner_id and sh.m = g.m and sh.app_slug = g.app_slug
    left join rev r on r.owner_id = g.owner_id and r.m = g.m and r.app_slug = g.app_slug
    left join cost_tx d on d.owner_id = g.owner_id and d.m = g.m and d.app_slug = g.app_slug and d.kind = 'cost'
    left join cost_tx s on s.owner_id = g.owner_id and s.m = g.m and s.app_slug is null and s.kind = 'cost'
    left join cost_tx bd on bd.owner_id = g.owner_id and bd.m = g.m and bd.app_slug = g.app_slug and bd.kind = 'boost'
    left join cost_tx bs on bs.owner_id = g.owner_id and bs.m = g.m and bs.app_slug is null and bs.kind = 'boost'
    left join cost_tx pd on pd.owner_id = g.owner_id and pd.m = g.m and pd.app_slug = g.app_slug and pd.kind = 'production'
    left join cost_tx ps on ps.owner_id = g.owner_id and ps.m = g.m and ps.app_slug is null and ps.kind = 'production'
    left join ads ad on ad.owner_id = g.owner_id and ad.m = g.m and ad.app_slug = g.app_slug
), out as (
  select owner_id, month, app_slug, revenue_cents, direct_cost_cents, allocated_cost_cents,
    platform_spend_cents + boost_cents as ad_spend_cents,
    revenue_cents - direct_cost_cents - allocated_cost_cents - platform_spend_cents - boost_cents - ad_production_cents as profit_cents,
    boost_cents, ad_production_cents
  from pnl
)
select owner_id, month, app_slug, revenue_cents, direct_cost_cents, allocated_cost_cents, ad_spend_cents, profit_cents,
  sum(profit_cents) over (partition by owner_id, app_slug order by month) as cumulative_profit_cents,
  boost_cents, ad_production_cents
from out
where revenue_cents <> 0 or direct_cost_cents <> 0 or allocated_cost_cents <> 0 or ad_spend_cents <> 0 or ad_production_cents <> 0;

-- What ad_spend holds per ad account, for the nightly lifetime reconciliation.
create or replace view public.v_ad_spend_by_account with (security_invoker = true) as
  select owner_id, platform, advertiser_id, sum(spend_cents)::bigint as spend_cents, min(day) as first_day, max(day) as last_day
  from public.ad_spend
  group by owner_id, platform, advertiser_id;

-- New views get no SELECT by default in this project: without these the Money
-- → Ads page shows no boosts and the cron reads every account as holding $0.
grant select on public.v_ad_extras, public.v_ad_spend_by_account to authenticated, service_role;
grant execute on function public.ad_tx_kind(text) to authenticated, service_role;
