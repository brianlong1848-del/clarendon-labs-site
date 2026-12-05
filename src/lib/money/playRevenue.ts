// ─── Google Play → revenue rows ──────────────────────────────────────────────
//
// Estimated developer proceeds per app per day, in USD, from the Play sales
// reports (src/lib/analytics/googleplay.ts explains the estimate: item price
// minus Google's 15% / 30% fee, refunds subtracted). Written next to the App
// Store rows with source 'play', so Money's P&L, ROAS and the Studio app add
// both stores up without knowing which is which. Non-USD sales are converted
// to USD at the sale day's rate and kept per currency in `fx` — same rule as
// ascRevenue.ts (2026-12-05).
//
// Play's earnings reports (the actual payout, in the payout currency) only
// land once a month; the sales estimate is what we have daily.

import { fetchPlayCached, playConfigured } from '@/lib/analytics/googleplay'
import { PLAY_PACKAGE_IDS } from '@/lib/ads/store'
import { addFx, type FxPart } from '@/lib/money/fx'

export type PlayRevenueRow = {
  owner_id: string
  source: 'play'
  app_slug: string
  period: string
  gross_cents: null
  proceeds_cents: number
  currency: 'USD'
  units: number
  external_ref: string
  fx: FxPart[] | null
}

export async function playRevenueRows(owner: string, days: number) {
  if (!playConfigured()) return { error: 'Play reports not configured (PLAY_REPORTS_BUCKET / PLAY_REPORTS_SA_JSON)' as const }
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
  const rows: PlayRevenueRow[] = []
  const other = new Set<string>()
  const converted = new Set<string>()
  const failedApps: Record<string, string> = {}
  let reportDate: string | null = null
  await Promise.all(Object.entries(PLAY_PACKAGE_IDS).map(async ([slug, pkg]) => {
    if (!pkg) return
    const m = await fetchPlayCached(pkg)
    if ('error' in m) { failedApps[slug] = m.error; return }
    if (m.reportDate && (!reportDate || m.reportDate > reportDate)) reportDate = m.reportDate
    // Per day: USD proceeds, plus each other currency converted at that day's rate.
    const byDay = new Map<string, { usd: number; units: number; fx: FxPart[] }>()
    for (const d of m.daily) {
      if (d.date < since) continue
      // d.proceeds already includes the converted currencies; take them back out, they're added per currency below.
      byDay.set(d.date, { usd: d.proceeds - (d.converted ?? 0), units: (d.units ?? 0) - (d.convertedUnits ?? 0), fx: [] })
    }
    for (const f of m.foreign ?? []) {
      if (f.date < since) continue
      const day = byDay.get(f.date) ?? { usd: 0, units: 0, fx: [] }
      const v = await addFx(day.fx, f.currency, f.amount, f.units, f.date)
      if (v === null) { other.add(f.currency); continue }
      converted.add(f.currency)
      day.usd += v; day.units += f.units
      byDay.set(f.date, day)
    }
    for (const [date, d] of byDay) {
      const cents = Math.round(d.usd * 100)
      if (cents === 0) continue
      rows.push({ owner_id: owner, source: 'play', app_slug: slug, period: date, gross_cents: null, proceeds_cents: cents, currency: 'USD', units: d.units, external_ref: '', fx: d.fx.length ? d.fx : null })
    }
  }))
  rows.sort((a, b) => a.period.localeCompare(b.period) || a.app_slug.localeCompare(b.app_slug))
  return { rows, otherCurrencies: Array.from(other).sort(), convertedCurrencies: Array.from(converted).sort(), failedApps, daysChecked: days, reportDate }
}
