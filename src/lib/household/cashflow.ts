// ─── Household cash flow: what counts as spending ────────────────────────────
//
// Pure (no database, no env), so npm test covers it. Money convention: positive
// = money OUT, same as transactions.amount_cents.
//
// Plaid files three different things under LOAN_PAYMENTS:
//   1. paying a card that is connected here: its purchases are already counted
//      one by one, so the payment itself is NOT spending;
//   2. paying a card that is not connected (e.g. Apple Card): the payment is the
//      only trace of those purchases, so it IS spending;
//   3. a mortgage or other loan: a real monthly bill, so it IS spending.
// (1) is recognised by its twin: the same amount arriving on a connected card
// within a few days. Everything else stays in.

export type CashRow = { account_id: string | null; posted_on: string; amount_cents: number; plaid_category: string | null; merchant: string | null }

/** Days a card payment may take to show on the other side. Load this much extra history before the window. */
export const PAIR_DAYS = 5
const dayNo = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400_000)

/** Rows that only move money onto a connected card (both sides of each payment). */
export function cardPayments(rows: CashRow[], creditAccountIds: Set<string>): Set<CashRow> {
  const onCard = (r: CashRow) => !!r.account_id && creditAccountIds.has(r.account_id)
  const loan = rows.filter((r) => r.plaid_category === 'LOAN_PAYMENTS')
  const received = loan.filter((r) => onCard(r) && r.amount_cents < 0)
  const out = new Set<CashRow>(received)
  const used = new Set<CashRow>()
  for (const p of loan.filter((r) => !onCard(r) && r.amount_cents > 0)) {
    const twin = received
      .filter((r) => !used.has(r) && -r.amount_cents === p.amount_cents && Math.abs(dayNo(r.posted_on) - dayNo(p.posted_on)) <= PAIR_DAYS)
      .sort((a, b) => Math.abs(dayNo(a.posted_on) - dayNo(p.posted_on)) - Math.abs(dayNo(b.posted_on) - dayNo(p.posted_on)))[0]
    if (twin) { used.add(twin); out.add(p) }
  }
  return out
}

/** Bank descriptions carry payroll ids, confirmation numbers and people's names after the merchant: keep the merchant only. */
export const cleanMerchant = (m: string) => m.replace(/\s+(DES:|ID:|INDN:|CO ID:|Conf(irmation)?#).*$/i, '').replace(/[X\d]{4,}/g, '').replace(/\s+/g, ' ').trim()

export function summarizeCashflow(all: CashRow[], creditAccountIds: Set<string>, since: string, days: number) {
  const internal = cardPayments(all, creditAccountIds) // pair first, then cut to the window
  const rows = all.filter((r) => r.posted_on >= since)
  const isTransfer = (r: CashRow) => /^TRANSFER/.test(r.plaid_category ?? '')
  const spending = rows.filter((r) => r.amount_cents > 0 && !isTransfer(r) && !internal.has(r))

  const by = new Map<string, { out_cents: number; in_cents: number; n: number }>()
  for (const t of rows) {
    if (internal.has(t)) continue
    const k = t.plaid_category ?? 'UNCATEGORIZED'
    const x = by.get(k) ?? { out_cents: 0, in_cents: 0, n: 0 }
    if (t.amount_cents > 0) x.out_cents += t.amount_cents; else x.in_cents += -t.amount_cents
    x.n++; by.set(k, x)
  }
  const categories = Array.from(by).map(([category, v]) => ({ category, ...v })).sort((a, b) => b.out_cents - a.out_cents)
  const outflow_cents = spending.reduce((n, r) => n + r.amount_cents, 0)
  // Income is what Plaid calls income. Transfers between the household's own accounts are not.
  const incomeRows = rows.filter((r) => r.amount_cents < 0 && /^INCOME/.test(r.plaid_category ?? ''))
  const income_cents = incomeRows.reduce((n, r) => n - r.amount_cents, 0)
  const income_deposits = incomeRows.map((r) => ({ posted_on: r.posted_on, amount_cents: -r.amount_cents })).sort((a, b) => b.posted_on.localeCompare(a.posted_on)).slice(0, 20)

  // Loans, and cards that are not connected here, by who was paid.
  const paid = new Map<string, { cents: number; n: number }>()
  for (const r of spending) {
    if (r.plaid_category !== 'LOAN_PAYMENTS') continue
    const k = cleanMerchant(r.merchant ?? '') || 'Unknown lender'
    const x = paid.get(k) ?? { cents: 0, n: 0 }
    x.cents += r.amount_cents; x.n++; paid.set(k, x)
  }
  const loan_payments = Array.from(paid).map(([payee, v]) => ({ payee, ...v })).sort((a, b) => b.cents - a.cents)
  const card_payments_cents = Array.from(internal).filter((r) => r.amount_cents > 0 && r.posted_on >= since).reduce((n, r) => n + r.amount_cents, 0)

  // Likely recurring bills: same merchant 3+ times, ~monthly.
  const byMerchant = new Map<string, { dates: string[]; amounts: number[] }>()
  for (const t of [...spending].sort((a, b) => b.posted_on.localeCompare(a.posted_on))) {
    const k = cleanMerchant(t.merchant ?? '').toLowerCase()
    if (!k) continue
    const x = byMerchant.get(k) ?? { dates: [], amounts: [] }
    x.dates.push(t.posted_on); x.amounts.push(t.amount_cents); byMerchant.set(k, x)
  }
  const recurring = Array.from(byMerchant).filter(([, v]) => v.dates.length >= 3).map(([merchant, v]) => {
    const ds = v.dates.map(dayNo).sort((a, b) => a - b)
    const avgGap = (ds[ds.length - 1] - ds[0]) / (ds.length - 1)
    return { merchant, charges: v.dates.length, avg_gap_days: Math.round(avgGap), last_amount_cents: v.amounts[0], last_charge: v.dates[0], monthly: avgGap >= 26 && avgGap <= 35 }
  }).filter((r) => r.monthly).sort((a, b) => b.last_amount_cents - a.last_amount_cents).slice(0, 25)

  return {
    since, days, income_cents, outflow_cents, avg_monthly_outflow_cents: Math.round(outflow_cents / (days / 30)),
    income_deposits, loan_payments, card_payments_cents, categories, recurring, transactions: rows.length,
  }
}
export type Cashflow = ReturnType<typeof summarizeCashflow>
