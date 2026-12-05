// ─── In-app boosts and ad production, from the Money ledger ─────────────────
//
// Pure (no imports), so node --test can load it. See adsReport.ts for where
// the rows come from (view v_ad_extras) and what the two kinds mean.

export type AdExtraRow = { posted_on: string; app_slug: string | null; kind: 'boost' | 'production'; merchant: string | null; amount_cents: number }
export type AdExtraItem = { day: string; app_slug: string | null; merchant: string; cents: number }
export type AdExtras = {
  boost_cents: number
  production_cents: number
  /** Per app ('shared' = no app on the ledger row). */
  by_app: Record<string, { boost_cents: number; production_cents: number }>
  boosts: AdExtraItem[]
  production: AdExtraItem[]
}

export function buildAdExtras(rows: AdExtraRow[], since?: string): AdExtras {
  const out: AdExtras = { boost_cents: 0, production_cents: 0, by_app: {}, boosts: [], production: [] }
  for (const r of [...rows].sort((a, b) => b.posted_on.localeCompare(a.posted_on))) {
    const day = String(r.posted_on).slice(0, 10)
    if (since && day < since) continue
    const cents = Number(r.amount_cents) || 0
    const app = (out.by_app[r.app_slug ?? 'shared'] ??= { boost_cents: 0, production_cents: 0 })
    const item = { day, app_slug: r.app_slug, merchant: r.merchant ?? 'Unknown', cents }
    if (r.kind === 'boost') { out.boost_cents += cents; app.boost_cents += cents; out.boosts.push(item) }
    else if (r.kind === 'production') { out.production_cents += cents; app.production_cents += cents; out.production.push(item) }
  }
  return out
}
