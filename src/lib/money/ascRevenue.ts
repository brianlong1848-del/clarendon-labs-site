// ─── App Store Connect → revenue rows ────────────────────────────────────────
//
// Developer proceeds per app per day, in USD, from the daily Sales Reports
// (same parsing as the analytics page — see src/lib/analytics/appstore.ts for
// why proceeds include in-app purchases via Parent Identifier). Proceeds are
// the source of truth for revenue; bank deposits are matched to them later
// (payouts). Non-USD proceeds are converted to USD at the sale day's rate
// (src/lib/money/fx.ts, 2026-12-05; before that they were dropped) and the
// original amounts are kept in `fx`. A currency with no rate is reported in
// `otherCurrencies` and left out. The monthly Finance report stays the source
// of truth for the exact payout.

import { getDay, getSku, signAppStoreJWT, type Row } from '@/lib/analytics/appstore'
import { analyticsRegistry } from '@/lib/analytics/registry'
import { addFx, type FxPart } from '@/lib/money/fx'

export type RevenueRow = {
  owner_id: string
  source: 'asc'
  app_slug: string
  period: string
  gross_cents: null
  proceeds_cents: number
  currency: 'USD'
  units: number
  external_ref: string
  /** Non-USD proceeds included above, per currency (null when the day was all USD). */
  fx: FxPart[] | null
}

async function dayProceeds(rows: Row[], appleAppId: string, sku: string | null, day: string, converted: Set<string>, other: Set<string>) {
  let usd = 0, units = 0
  const fx: FxPart[] = []
  // Sum each foreign currency first, then convert once per currency.
  const foreign = new Map<string, { amount: number; units: number }>()
  for (const r of rows) {
    const isApp = r.appleId === appleAppId
    const isChild = !!sku && r.parent === sku && !isApp
    if (!isApp && !isChild) continue
    const amount = r.units * r.proceeds
    if (amount === 0) continue
    if (r.currency && r.currency !== 'USD') {
      const f = foreign.get(r.currency) ?? { amount: 0, units: 0 }
      f.amount += amount; f.units += r.units
      foreign.set(r.currency, f)
      continue
    }
    usd += amount
    units += r.units
  }
  for (const [cur, f] of foreign) {
    const v = await addFx(fx, cur, f.amount, f.units, day)
    if (v === null) { other.add(cur); continue }
    converted.add(cur)
    usd += v
    units += f.units
  }
  return { cents: Math.round(usd * 100), units, fx: fx.length ? fx : null }
}

export async function ascRevenueRows(owner: string, days: number) {
  const jwt = signAppStoreJWT()
  const vendor = process.env.ASC_VENDOR_NUMBER
  if (!jwt || !vendor) return { error: 'ASC env vars missing' as const }

  const apps = analyticsRegistry()
  const skus = await Promise.all(apps.map((a) => getSku(a.appStoreId, jwt)))
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(Date.now() - (i + 1) * 86400000).toISOString().slice(0, 10))
  const reports = await Promise.all(dates.map((d) => getDay(d, jwt, vendor)))

  const rows: RevenueRow[] = []
  const other = new Set<string>()
  const converted = new Set<string>()
  const failedDays: string[] = []
  for (let i = 0; i < reports.length; i++) {
    const rep = reports[i]
    if (rep === 'error') { failedDays.push(dates[i]); continue }
    if (rep === 'missing') continue // not published yet, or no sales at all that day
    for (let j = 0; j < apps.length; j++) {
      const { cents, units, fx } = await dayProceeds(rep, apps[j].appStoreId, skus[j], dates[i], converted, other)
      if (cents !== 0) rows.push({
        owner_id: owner, source: 'asc', app_slug: apps[j].id, period: dates[i],
        gross_cents: null, proceeds_cents: cents, currency: 'USD', units, external_ref: '', fx,
      })
    }
  }
  return { rows, otherCurrencies: Array.from(other).sort(), convertedCurrencies: Array.from(converted).sort(), failedDays, daysChecked: days }
}
