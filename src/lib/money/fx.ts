// ─── FX: other currencies → USD at the sale day's rate ──────────────────────
//
// SERVER ONLY. Revenue syncs (App Store, Google Play, Stripe) and the Apple Ads
// spend sync convert non-USD amounts with this instead of dropping them
// (2026-12-05). One rate table per day, fetched once per server instance:
//
//   1. fawazahmed0/currency-api (daily, ~200 currencies incl. every App Store
//      proceeds currency), jsDelivr first, its Cloudflare mirror second
//   2. Frankfurter (ECB reference rates, ~30 currencies) as the last fallback
//
// If the day isn't published yet (today, or a source lagging), it walks back up
// to 4 days and says which day it used. The monthly App Store / Play payout
// reports stay the source of truth for the exact payout; this is an estimate
// good to a percent or so, and every converted row keeps the original amount
// (revenue.fx) so it can be traced.

export type FxRate = { currency: string; perUsd: number; rateDay: string; source: string }
export type FxPart = { currency: string; amount: number; usd: number; units: number; rate_day: string; rate: number }

type Table = { day: string; source: string; perUsd: Record<string, number> }

const tables = new Map<string, Promise<Table | null>>()

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}

async function fetchTable(day: string): Promise<Table | null> {
  for (const url of [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day}/v1/currencies/usd.min.json`,
    `https://${day}.currency-api.pages.dev/v1/currencies/usd.min.json`,
  ]) {
    try {
      const j = (await getJson(url)) as { date?: string; usd?: Record<string, number> }
      if (j?.usd && Object.keys(j.usd).length > 20) {
        const perUsd: Record<string, number> = {}
        for (const [k, v] of Object.entries(j.usd)) if (typeof v === 'number' && v > 0) perUsd[k.toUpperCase()] = v
        return { day: j.date ?? day, source: 'currency-api', perUsd }
      }
    } catch { /* next source */ }
  }
  try {
    const j = (await getJson(`https://api.frankfurter.dev/v1/${day}?base=USD`)) as { date?: string; rates?: Record<string, number> }
    // Frankfurter answers a weekend / holiday with the previous business day; only accept that, never a later one.
    if (j?.rates && (!j.date || j.date <= day)) return { day: j.date ?? day, source: 'ecb', perUsd: { ...j.rates, USD: 1 } }
  } catch { /* none */ }
  return null
}

function tableFor(day: string): Promise<Table | null> {
  let t = tables.get(day)
  if (!t) {
    t = fetchTable(day)
    tables.set(day, t)
    // Don't cache a miss for long: a day that isn't published yet will be soon.
    t.then((v) => { if (!v) setTimeout(() => tables.delete(day), 10 * 60_000).unref?.() })
  }
  return t
}

/** Units of `currency` per 1 USD on `day` (or the nearest earlier published day, up to 4 back). */
export async function usdRate(currency: string, day: string): Promise<FxRate | null> {
  const cur = currency.toUpperCase()
  if (cur === 'USD') return { currency: 'USD', perUsd: 1, rateDay: day, source: 'identity' }
  const today = new Date().toISOString().slice(0, 10)
  let d = day > today ? today : day
  for (let i = 0; i <= 4; i++, d = addDays(d, -1)) {
    const t = await tableFor(d)
    const r = t?.perUsd[cur]
    if (t && r) return { currency: cur, perUsd: r, rateDay: t.day, source: t.source }
  }
  return null
}

/** `amount` (major units of `currency`) in USD on `day`, rounded to the cent, or null if no rate. */
export async function toUsd(amount: number, currency: string, day: string): Promise<{ usd: number; rate: FxRate } | null> {
  const rate = await usdRate(currency, day)
  if (!rate) return null
  return { usd: Math.round((amount / rate.perUsd) * 100) / 100, rate }
}

/** Stripe's zero-decimal currencies: amounts are whole units, not cents (stripe.com/docs/currencies). */
export const ZERO_DECIMAL = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF'])

/**
 * Adds one non-USD amount to a running per-row list (merged per currency) after
 * converting it; returns the USD value, or null when no rate was found (the
 * caller reports the currency instead of writing it).
 */
export async function addFx(parts: FxPart[], currency: string, amount: number, units: number, day: string): Promise<number | null> {
  const c = await toUsd(amount, currency, day)
  if (!c) return null
  const p = parts.find((x) => x.currency === currency.toUpperCase())
  if (p) { p.amount = Math.round((p.amount + amount) * 100) / 100; p.usd = Math.round((p.usd + c.usd) * 100) / 100; p.units += units }
  else parts.push({ currency: currency.toUpperCase(), amount: Math.round(amount * 100) / 100, usd: c.usd, units, rate_day: c.rate.rateDay, rate: c.rate.perUsd })
  return c.usd
}
