# HANDOFF — Money: revenue in other currencies, Apple Ads spend, YulePick ads state (2026-12-05)
Written by Cowork (master project; can't build/push). Brian asked whether the admin is capturing revenue. It is not, for anything sold outside the US.

## What is wrong (checked against the databases 2026-12-05)
1. **Sales in other currencies are dropped.** `src/lib/money/ascRevenue.ts` (`dayProceeds`) skips every row whose proceeds currency is not USD; `playRevenue.ts` does the same; check `stripeRevenue.ts` (`otherCurrencies`). YulePick's first two real Host Pass sales (yulepick DB `host_pass_entitlements`, 2026-12-04, refs `apple:110003889248973` priced 3,99 € and `apple:440003493044271` priced $89.00 in a local currency) are missing from studio `revenue`, which has no YulePick row at all.
2. **Apple search ad spend is not in `ad_spend`.** `src/lib/money/adSpend.ts` only knows `tiktok | meta`. The YulePick Apple search ad (campaign 2145178622, $15/day to Dec 24) is spending without showing in Money · Ads. Brian asked for Apple Ads data on 2026-11-21.
3. **`src/lib/ads/strategy.ts` still has YulePick `ads_state: 'live'`.** The test ended 2026-11-30 (revenue strategy file, verdict 2026-12-03). Set it to paused, keep the Apple search ad noted as the one approved exception.

## Do
1. Convert instead of skip: write non-USD proceeds as USD using the rate for the sale day (one small helper, cached per day; keep `currency: 'USD'`, put the original currency and amount in `external_ref` or a new optional column so the row can be traced). Apply to App Store, Google Play and Stripe. Keep reporting `otherCurrencies` in the cron response.
2. Backfill: run `/api/cron/asc-revenue?days=120` signed in, then confirm the two Dec 4 YulePick rows exist and Money shows them. The monthly Finance report stays the source of truth for the exact payout.
3. Add Apple Ads to the ad-spend sync (platform `apple`), new fields optional so the current Studio build keeps working; mirror in studio-ios Money → Ads.
4. strategy.ts change above, plus its regression test.
5. Check both stores and the website path for each fix (two-platform rule).

Paste-back: SHAs, deploy state, the revenue rows now present for YulePick, Apple Ads spend Nov 23 → today, what is Unverified.
