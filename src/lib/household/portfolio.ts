// ─── The household picture ───────────────────────────────────────────────────
//
// SERVER ONLY. One function, buildPicture(), assembles everything the Overview,
// Holdings and the advisor need: accounts with values, holdings priced live
// (FMP) or at Plaid's close, net worth with 1-day / 30-day / YTD deltas,
// allocation vs the target, and the cash buffer. Reads the household tables
// through the service-role client (the routes have already checked the member).

import type { StudioDb } from '@/lib/money/studioDb'
import { dropDuplicateAccounts, ownedShare } from './accounts'
import { PAIR_DAYS, summarizeCashflow, type CashRow } from './cashflow'
import { chicagoDay, fmpStatus, getSetting, heldTickers, quotesFor, refreshQuotes, type Quote } from './marketData'

export type Bucket = 'equity_us' | 'equity_intl' | 'bonds' | 'cash' | 'other'
export const BUCKETS: Bucket[] = ['equity_us', 'equity_intl', 'bonds', 'cash', 'other']
export const BUCKET_LABEL: Record<Bucket, string> = { equity_us: 'US stocks', equity_intl: 'International stocks', bonds: 'Bonds', cash: 'Cash', other: 'Other' }
export const DEFAULT_TARGET: Record<Bucket, number> = { equity_us: 60, equity_intl: 20, bonds: 15, cash: 5, other: 0 }

export type AccountRow = {
  id: string; institution: string | null; name: string | null; mask: string | null
  account_type: string | null; account_subtype: string | null; plaid_item_id: string | null
  balance_current_cents: number | null; balance_available_cents: number | null; balance_updated_at: string | null
  is_liability: boolean; item_status: string | null; last_synced_at: string | null; last_error: string | null; products: string[] | null
  /** What it is worth to the household right now (holdings at live prices for brokerages). */
  value_cents: number
  holdings_count: number
}

export type HoldingRow = {
  account_id: string; account_name: string; institution: string | null
  security_id: string; ticker: string | null; name: string | null; type: string | null; is_cash_equivalent: boolean
  quantity: number; cost_basis_cents: number | null; institution_price: number | null; institution_value_cents: number; as_of: string
  price: number | null; price_source: 'fmp' | 'plaid' | 'institution'; price_as_of: string | null; change_pct: number | null
  value_cents: number; gain_cents: number | null; gain_pct: number | null; weight: number
  bucket: Bucket; sector: string | null
}

export type Picture = {
  asOf: string
  accounts: AccountRow[]
  holdings: HoldingRow[]
  /** Stock plan shares that have not vested: shown, but in no total, weight or allocation. */
  unvested: { account_id: string; ticker: string | null; name: string | null; quantity: number; value_cents: number }[]
  netWorth: { total_cents: number; assets_cents: number; liabilities_cents: number; investments_cents: number }
  deltas: { d1_cents: number | null; d30_cents: number | null; ytd_cents: number | null }
  allocation: { actual_cents: Record<Bucket, number>; actual_pct: Record<Bucket, number>; target_pct: Record<Bucket, number>; drift_pts: Record<Bucket, number>
    /** Investment accounts whose positions aren't shared with us: counted in the total, in no bucket. */
    unseen_cents: number; unseen_pct: number }
  cash: { cents: number; avg_monthly_outflow_cents: number; months: number | null; target_months: number }
  concentration: { names: { ticker: string; weight: number }[]; sectors: { sector: string; weight: number }[] }
  fmp: Awaited<ReturnType<typeof fmpStatus>>
  settings: Record<string, unknown>
}

type Security = { id: string; ticker: string | null; name: string | null; type: string | null; cusip: string | null; is_cash_equivalent: boolean | null; close_price: number | null; close_price_as_of: string | null }
type Holding = { account_id: string; security_id: string; quantity: number; cost_basis_cents: number | null; institution_price: number | null; institution_value_cents: number; as_of: string }

const round = (n: number) => Math.round(n)
/** An investment account with money in it but no positions: Plaid shares its balance only. */
export const isUnseen = (a: Pick<AccountRow, 'is_liability' | 'account_type' | 'holdings_count' | 'value_cents'>) =>
  !a.is_liability && a.account_type === 'investment' && a.holdings_count === 0 && a.value_cents > 0

/** Asset-class bucket for one security, from Plaid's type, FMP's profile (if cached) and the household's own overrides. */
function classify(s: Security, profile: { isEtf?: boolean; isFund?: boolean; country?: string; sector?: string } | undefined, overrides: Record<string, Bucket>): Bucket {
  if (s.ticker && overrides[s.ticker]) return overrides[s.ticker]
  if (s.is_cash_equivalent || s.type === 'cash') return 'cash'
  if (s.type === 'fixed income') return 'bonds'
  if (s.type === 'derivative' || s.type === 'cryptocurrency' || s.type === 'loan' || s.type === 'other') return 'other'
  const name = (s.name ?? '').toLowerCase()
  if (/\bbond|treasury|fixed income|aggregate|\bbnd\b|\bagg\b|money market/.test(name)) return 'bonds'
  if (/international|intl|emerging|ex-us|ex us|europe|pacific|global ex|developed markets|\bvxus\b|\bvea\b|\bvwo\b|\bveu\b/.test(name)) return 'equity_intl'
  if (profile?.country && profile.country !== 'US') return 'equity_intl'
  return 'equity_us'
}

export async function buildPicture(db: StudioDb, opts: { refreshQuotes?: boolean } = {}): Promise<Picture> {
  const [accts, hold, settingsRows] = await Promise.all([
    db.select<Omit<AccountRow, 'value_cents' | 'holdings_count'>[]>('v_household_accounts', 'select=*&order=institution,name'),
    db.select<Holding[]>('holdings', 'select=account_id,security_id,quantity,cost_basis_cents,institution_price,institution_value_cents,as_of'),
    db.select<{ key: string; value: unknown }[]>('household_settings', 'select=key,value'),
  ])
  if (!accts.ok) throw new Error(accts.error)
  const settings: Record<string, unknown> = {}
  for (const r of settingsRows.ok ? settingsRows.data : []) settings[r.key] = r.value
  const overrides = (settings.asset_class_overrides as Record<string, Bucket> | undefined) ?? {}
  const target: Record<Bucket, number> = { ...DEFAULT_TARGET, ...((settings.target_allocation as Partial<Record<Bucket, number>> | undefined) ?? {}) }
  const targetMonths = Number(settings.cash_buffer_months ?? 6) || 6

  // An account linked through two connections is one account: count it, and its positions, once.
  const heldRows = new Map<string, number>()
  for (const h of hold.ok ? hold.data : []) heldRows.set(h.account_id, (heldRows.get(h.account_id) ?? 0) + 1)
  const accountRows = dropDuplicateAccounts(accts.data, (id) => heldRows.get(id) ?? 0)
  const dropped = new Set(accts.data.map((a) => a.id))
  for (const a of accountRows) dropped.delete(a.id)
  const holdingsRaw = (hold.ok ? hold.data : []).filter((h) => !dropped.has(h.account_id))
  const secIds = Array.from(new Set(holdingsRaw.map((h) => h.security_id)))
  const secs = secIds.length ? await db.select<Security[]>('securities', `select=id,ticker,name,type,cusip,is_cash_equivalent,close_price,close_price_as_of&id=in.(${secIds.map(encodeURIComponent).join(',')})`) : { ok: true as const, data: [] as Security[] }
  const secById = new Map((secs.ok ? secs.data : []).map((s) => [s.id, s]))

  // Prices: refresh what is stale (when asked), then read the cache + Plaid closes.
  const tickers = await heldTickers(db)
  if (opts.refreshQuotes) await refreshQuotes(db, tickers).catch((e) => console.error('[household] quotes', e))
  const quotes: Record<string, Quote> = await quotesFor(db, tickers)
  // Cached FMP profiles (never a new call here) for sector / country.
  const profKeys = tickers.map((t) => `profile:symbol=${t}`)
  const prof = profKeys.length ? await db.select<{ key: string; value: { data?: { sector?: string; country?: string; isEtf?: boolean; isFund?: boolean }[] } }[]>('fmp_cache', `select=key,value&key=in.(${profKeys.map(encodeURIComponent).join(',')})`) : { ok: true as const, data: [] }
  const profileBy = new Map<string, { sector?: string; country?: string; isEtf?: boolean; isFund?: boolean }>()
  for (const r of prof.ok ? prof.data : []) { const p = r.value?.data?.[0]; if (p) profileBy.set(r.key.slice('profile:symbol='.length), p) }

  const acctBy = new Map(accountRows.map((a) => [a.id, a]))
  const listed: HoldingRow[] = holdingsRaw.map((h) => {
    const s = secById.get(h.security_id) ?? { id: h.security_id, ticker: null, name: null, type: null, cusip: null, is_cash_equivalent: false, close_price: null, close_price_as_of: null }
    const a = acctBy.get(h.account_id)
    const q = s.ticker ? quotes[s.ticker] : undefined
    const price = q?.price ?? h.institution_price ?? s.close_price ?? null
    const price_source: HoldingRow['price_source'] = q ? q.source : 'institution'
    const value_cents = price != null && !s.is_cash_equivalent ? round(Number(h.quantity) * price * 100) : Number(h.institution_value_cents)
    const gain_cents = h.cost_basis_cents != null ? value_cents - Number(h.cost_basis_cents) : null
    const p = s.ticker ? profileBy.get(s.ticker) : undefined
    return {
      account_id: h.account_id, account_name: `${a?.name ?? 'Account'}${a?.mask ? ` ···${a.mask}` : ''}`, institution: a?.institution ?? null,
      security_id: s.id, ticker: s.ticker, name: s.name, type: s.type, is_cash_equivalent: !!s.is_cash_equivalent,
      quantity: Number(h.quantity), cost_basis_cents: h.cost_basis_cents != null ? Number(h.cost_basis_cents) : null,
      institution_price: h.institution_price, institution_value_cents: Number(h.institution_value_cents), as_of: h.as_of,
      price, price_source, price_as_of: q?.as_of ?? h.as_of, change_pct: q?.change_pct ?? null,
      value_cents, gain_cents, gain_pct: gain_cents != null && h.cost_basis_cents ? (gain_cents / Number(h.cost_basis_cents)) * 100 : null,
      weight: 0, bucket: classify(s, p, overrides), sector: p?.sector ?? null,
    }
  })
  const listedBy = new Map<string, number>()
  for (const h of listed) listedBy.set(h.account_id, (listedBy.get(h.account_id) ?? 0) + h.institution_value_cents)
  const holdings: HoldingRow[] = []
  const unvested: Picture['unvested'] = []
  for (const h of listed) {
    const a = acctBy.get(h.account_id)
    const own = a ? ownedShare(a, listedBy.get(h.account_id) ?? 0) : 1
    if (own < 1) unvested.push({ account_id: h.account_id, ticker: h.ticker, name: h.name, quantity: h.quantity * (1 - own), value_cents: round(h.value_cents * (1 - own)) })
    if (own === 0) continue
    const part = (n: number | null) => (n == null ? null : round(n * own))
    holdings.push(own === 1 ? h : { ...h, quantity: h.quantity * own, cost_basis_cents: part(h.cost_basis_cents), institution_value_cents: round(h.institution_value_cents * own), value_cents: round(h.value_cents * own), gain_cents: part(h.gain_cents) })
  }
  const holdings_cents = holdings.reduce((n, h) => n + h.value_cents, 0)
  for (const h of holdings) h.weight = holdings_cents > 0 ? (h.value_cents / holdings_cents) * 100 : 0

  // Account values: brokerages = their holdings when we have any, else the balance.
  const heldBy = new Map<string, { value: number; n: number }>()
  for (const h of holdings) { const x = heldBy.get(h.account_id) ?? { value: 0, n: 0 }; x.value += h.value_cents; x.n++; heldBy.set(h.account_id, x) }
  const accounts: AccountRow[] = accountRows.map((a) => {
    const hb = heldBy.get(a.id)
    const bal = Number(a.balance_current_cents ?? 0)
    return { ...a, value_cents: a.is_liability ? bal : hb?.n ? hb.value : bal, holdings_count: hb?.n ?? 0 }
  })
  const assets_cents = accounts.filter((a) => !a.is_liability).reduce((n, a) => n + a.value_cents, 0)
  const liabilities_cents = accounts.filter((a) => a.is_liability).reduce((n, a) => n + Math.abs(a.value_cents), 0)
  const total_cents = assets_cents - liabilities_cents
  const unseen_cents = accounts.filter(isUnseen).reduce((n, a) => n + a.value_cents, 0)
  // A bank-style account's cash can also arrive as a "position"; that is cash, not an investment.
  const investments_cents = holdings.reduce((n, h) => n + (acctBy.get(h.account_id)?.account_type === 'depository' ? 0 : h.value_cents), 0) + unseen_cents

  // Snapshots: write today's, read the comparison points.
  const today = chicagoDay()
  const yearStart = `${today.slice(0, 4)}-01-01`
  const ago = (d: number) => new Date(Date.parse(today + 'T12:00:00Z') - d * 86400_000).toISOString().slice(0, 10)
  if (accounts.length) {
    await db.upsert('household_snapshots', [{ day: today, net_worth_cents: total_cents, assets_cents, liabilities_cents, by_account: accounts.map((a) => ({ id: a.id, value_cents: a.value_cents })) }], 'day')
  }
  const snaps = await db.select<{ day: string; net_worth_cents: number }[]>('household_snapshots', `select=day,net_worth_cents&day=lt.${today}&order=day.desc&limit=400`)
  const at = (onOrBefore: string) => (snaps.ok ? snaps.data.find((s) => s.day <= onOrBefore) : undefined)
  // A missed snapshot may stand in for its neighbour, but a week-old one is not "1 day".
  const near = (daysBack: number, slack: number) => { const s = at(ago(daysBack)); return s && s.day >= ago(daysBack + slack) ? s : undefined }
  const delta = (s: { net_worth_cents: number } | undefined) => (s ? total_cents - Number(s.net_worth_cents) : null)
  const deltas = { d1_cents: delta(near(1, 1)), d30_cents: delta(near(30, 5)), ytd_cents: delta(at(ago(1)) && at(yearStart) ? at(yearStart) : undefined) }

  // Allocation: holdings by bucket, plus depository cash as cash.
  const actual_cents = { equity_us: 0, equity_intl: 0, bonds: 0, cash: 0, other: 0 } as Record<Bucket, number>
  for (const h of holdings) actual_cents[h.bucket] += h.value_cents
  const depositoryCash = accounts.filter((a) => !a.is_liability && a.account_type === 'depository' && !a.holdings_count).reduce((n, a) => n + Number(a.balance_available_cents ?? a.balance_current_cents ?? 0), 0)
  actual_cents.cash += depositoryCash
  const allocTotal = BUCKETS.reduce((n, b) => n + actual_cents[b], 0) + unseen_cents
  const actual_pct = Object.fromEntries(BUCKETS.map((b) => [b, allocTotal > 0 ? (actual_cents[b] / allocTotal) * 100 : 0])) as Record<Bucket, number>
  const drift_pts = Object.fromEntries(BUCKETS.map((b) => [b, actual_pct[b] - (target[b] ?? 0)])) as Record<Bucket, number>

  // Cash buffer: cash on hand vs average monthly outflow over the last 90 days.
  const { avg_monthly_outflow_cents } = await cashflowByCategory(db, 90)
  const cashCents = actual_cents.cash
  const cash = { cents: cashCents, avg_monthly_outflow_cents, months: avg_monthly_outflow_cents > 0 ? cashCents / avg_monthly_outflow_cents : null, target_months: targetMonths }

  // Concentration: biggest names and sectors by weight of investments.
  const byName = new Map<string, number>()
  const bySector = new Map<string, number>()
  for (const h of holdings) {
    if (h.is_cash_equivalent) continue
    const key = h.ticker ?? h.name ?? h.security_id
    byName.set(key, (byName.get(key) ?? 0) + h.weight)
    if (h.sector) bySector.set(h.sector, (bySector.get(h.sector) ?? 0) + h.weight)
  }
  const concentration = {
    names: Array.from(byName).map(([ticker, weight]) => ({ ticker, weight })).sort((a, b) => b.weight - a.weight).slice(0, 8),
    sectors: Array.from(bySector).map(([sector, weight]) => ({ sector, weight })).sort((a, b) => b.weight - a.weight).slice(0, 8),
  }

  return {
    asOf: new Date().toISOString(), accounts, holdings: holdings.sort((a, b) => b.value_cents - a.value_cents), unvested,
    netWorth: { total_cents, assets_cents, liabilities_cents, investments_cents },
    deltas, allocation: { actual_cents, actual_pct, target_pct: target, drift_pts, unseen_cents, unseen_pct: allocTotal > 0 ? (unseen_cents / allocTotal) * 100 : 0 }, cash, concentration,
    fmp: await fmpStatus(db), settings,
  }
}

/** Household cash flow over the last `days` days. What counts as spending is decided in cashflow.ts. */
export async function cashflowByCategory(db: StudioDb, days = 90) {
  const back = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10)
  const [cards, r] = await Promise.all([
    db.select<{ id: string }[]>('money_accounts', 'select=id&scope=eq.household&account_type=eq.credit'),
    // A few days more than asked, so a card payment at the edge still finds its other side.
    db.select<CashRow[]>('transactions', `select=account_id,amount_cents,plaid_category,merchant,posted_on&scope=eq.household&posted_on=gte.${back(days + PAIR_DAYS)}&order=posted_on.desc&limit=3000`),
  ])
  if (!cards.ok) throw new Error(cards.error)
  if (!r.ok) throw new Error(r.error)
  return summarizeCashflow(r.data.map((t) => ({ ...t, amount_cents: Number(t.amount_cents) })), new Set(cards.data.map((c) => c.id)), back(days), days)
}

/** Shortcut used by Settings and the advisor. */
export const householdSetting = getSetting
