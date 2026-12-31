// ─── Picking which companies are worth a closer look ─────────────────────────
//
// Pure, so npm test covers it. The free market-data plan only answers for about
// 87 large US-listed names and has no screener, so ideas start from the fixed
// list below (only companies that report in dollars, or per-share cash wouldn't
// match the price). A ticker the plan refuses is skipped on its own. The ranking is
// plain arithmetic on reported figures; Claude only sees the shortlist.

export type Company = { ticker: string; name: string; sector: string }
const list = (sector: string, rows: string): Company[] => rows.split(',').map((r) => { const [ticker, name] = r.trim().split(':'); return { ticker, name, sector } })
export const UNIVERSE: Company[] = [
  ...list('Technology', 'AAPL:Apple, MSFT:Microsoft, NVDA:Nvidia, AMD:AMD, INTC:Intel, CSCO:Cisco, ADBE:Adobe, PLTR:Palantir, SHOP:Shopify, UBER:Uber'),
  ...list('Communication', 'GOOGL:Alphabet, META:Meta, NFLX:Netflix, DIS:Disney, T:AT&T, VZ:Verizon, PINS:Pinterest'),
  ...list('Consumer', 'AMZN:Amazon, TSLA:Tesla, NKE:Nike, SBUX:Starbucks, TGT:Target, WMT:Walmart, COST:Costco, KO:Coca-Cola, PEP:PepsiCo, GM:General Motors, F:Ford, ETSY:Etsy, MGM:MGM Resorts'),
  ...list('Financials', 'JPM:JPMorgan Chase, BAC:Bank of America, WFC:Wells Fargo, C:Citigroup, GS:Goldman Sachs, V:Visa, PYPL:PayPal, SOFI:SoFi, COIN:Coinbase, HOOD:Robinhood'),
  ...list('Health care', 'JNJ:Johnson & Johnson, PFE:Pfizer, ABBV:AbbVie, UNH:UnitedHealth, MRNA:Moderna, HCA:HCA Healthcare'),
  ...list('Industrials', 'BA:Boeing, GE:GE Aerospace, LMT:Lockheed Martin, FDX:FedEx, DAL:Delta Air Lines, UAL:United Airlines'),
  ...list('Energy', 'XOM:Exxon Mobil, CVX:Chevron, ET:Energy Transfer'),
]

/** Broad, low-cost index funds. Always offered; the free plan has no fund prices, and says so. */
export const FUNDS: (Company & { what: string })[] = [
  { ticker: 'VTI', name: 'Vanguard Total Stock Market ETF', sector: 'US stocks', what: 'the whole US stock market' },
  { ticker: 'VOO', name: 'Vanguard S&P 500 ETF', sector: 'US stocks', what: '500 large US companies' },
  { ticker: 'VXUS', name: 'Vanguard Total International Stock ETF', sector: 'International stocks', what: 'stocks outside the US' },
  { ticker: 'VT', name: 'Vanguard Total World Stock ETF', sector: 'World stocks', what: 'US and international stocks in one fund' },
  { ticker: 'BND', name: 'Vanguard Total Bond Market ETF', sector: 'Bonds', what: 'US investment-grade bonds' },
]

export type Metrics = { price: number; pe: number | null; roe: number | null; margin: number | null; debt_to_equity: number | null; fcf_per_share: number | null }
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Return on equity from FMP's ratios-ttm row, which has no such field: earnings over equity, per share. Meaningless when equity is negative. */
export function returnOnEquity(r: Record<string, unknown>): number | null {
  const earned = n(r.netIncomePerShareTTM), equity = n(r.shareholdersEquityPerShareTTM)
  return earned != null && equity != null && equity > 0 ? earned / equity : null
}

/** The figures compared, read from FMP's ratios-ttm row. */
export const metricsFrom = (r: Record<string, unknown>, price: number): Metrics => ({
  price, pe: n(r.priceToEarningsRatioTTM), roe: returnOnEquity(r), margin: n(r.netProfitMarginTTM),
  debt_to_equity: n(r.debtToEquityRatioTTM), fcf_per_share: n(r.freeCashFlowPerShareTTM),
})

export type Ranked = Company & Metrics & { score: number }

/** Average rank (0–100) on cheapness, profitability, cash generation and debt. Loss-makers and thin data are left out. */
export function rank(rows: (Company & Metrics)[]): Ranked[] {
  const measures: ((r: Company & Metrics) => number | null)[] = [
    (r) => (r.pe != null && r.pe > 0 ? 1 / r.pe : null),
    (r) => r.roe,
    (r) => r.margin,
    (r) => (r.fcf_per_share != null && r.price > 0 ? r.fcf_per_share / r.price : null),
    // A bank's debt is its business. Below zero means the company owes more than it owns, so it ranks last, not unmeasured.
    (r) => (r.debt_to_equity == null || r.sector === 'Financials' ? null : r.debt_to_equity < 0 ? -Infinity : -r.debt_to_equity),
  ]
  const usable = rows.filter((r) => r.price > 0 && (r.margin ?? 0) > 0 && measures.filter((m) => m(r) != null).length >= 3)
  const cols = measures.map((m) => usable.map(m).filter((v): v is number => v != null))
  return usable.map((r) => {
    const parts = measures.flatMap((m, i) => { const v = m(r); return v == null ? [] : [(cols[i].filter((x) => x <= v).length / cols[i].length) * 100] })
    return { ...r, score: Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) }
  }).sort((a, b) => b.score - a.score || a.ticker.localeCompare(b.ticker))
}

/** The best `n`, with at most `perSector` from any one sector. */
export function shortlist(ranked: Ranked[], n = 12, perSector = 3): Ranked[] {
  const used = new Map<string, number>()
  return ranked.filter((r) => { const c = used.get(r.sector) ?? 0; if (c >= perSector) return false; used.set(r.sector, c + 1); return true }).slice(0, n)
}

export const MAX_STOCK_SHARE = 0.05
/** Cash that may be invested: what is left above the buffer once the cards are paid. */
export const spareCash = (cash: number, monthly: number, months: number, cards: number) => Math.max(0, Math.round(cash - monthly * months - cards))

/** Hold suggested amounts to the rules whatever the model wrote: one company at most 5% of investments plus spare cash
 *  (counting what is already held), and everything together within the spare cash. */
export function capAmounts<T extends { ticker: string; type: 'stock' | 'fund'; amount_cents: number }>(ideas: T[], spare: number, invested: number, held: Record<string, number> = {}): T[] {
  let left = spare
  return ideas.map((i) => {
    const room = i.type === 'stock' ? Math.max(0, Math.floor((invested + spare) * MAX_STOCK_SHARE) - (held[i.ticker] ?? 0)) : Infinity
    const amount_cents = Math.max(0, Math.min(Math.round(i.amount_cents), room, left))
    left -= amount_cents
    return { ...i, amount_cents }
  })
}
