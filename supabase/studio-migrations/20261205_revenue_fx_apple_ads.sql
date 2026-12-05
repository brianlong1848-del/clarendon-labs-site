-- Applied to clarendon-studio 2026-12-05 as migration revenue_fx_apple_ads.
-- 1. revenue.fx: non-USD sales are now converted to USD at the sale day's rate
--    (src/lib/money/fx.ts) instead of being dropped. proceeds_cents / gross_cents
--    stay USD; fx keeps what was converted, per currency:
--    [{ "currency": "EUR", "amount": 2.79, "usd": 3.25, "units": 1, "rate_day": "2026-12-04", "rate": 0.858 }]
--    null = the row was all USD. Optional: older Studio builds ignore it.
alter table public.revenue add column if not exists fx jsonb;
comment on column public.revenue.fx is 'Non-USD amounts converted into this row (per currency: amount in that currency, usd, units, rate_day, rate = units per USD). Null when all USD.';

-- 2. ad_spend: Apple Ads (App Store search ads) spend, platform ''apple''.
alter table public.ad_spend drop constraint if exists ad_spend_platform_check;
alter table public.ad_spend add constraint ad_spend_platform_check check (platform = any (array['tiktok'::text, 'meta'::text, 'apple'::text]));
