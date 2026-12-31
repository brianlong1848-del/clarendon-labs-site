// Run: npm test. Pins how companies are shortlisted, and that no suggestion can
// be bigger than the rules allow whatever the model writes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { capAmounts, FUNDS, metricsFrom, rank, shortlist, spareCash, UNIVERSE, type Company, type Metrics } from './ideaScreen.ts'

const co = (ticker: string, m: Partial<Metrics> = {}, sector = 'Technology'): Company & Metrics => ({ ticker, name: ticker, sector, price: 100, pe: 20, roe: 0.2, margin: 0.2, debt_to_equity: 1, fcf_per_share: 5, ...m })

test('better figures rank higher; loss-makers and thin data are left out', () => {
  const r = rank([co('MID'), co('BEST', { pe: 10, roe: 0.4, margin: 0.4, debt_to_equity: 0.1, fcf_per_share: 9 }), co('LOSS', { margin: -0.1 }), co('THIN', { pe: null, roe: null, fcf_per_share: null })])
  assert.deepEqual(r.map((x) => x.ticker), ['BEST', 'MID'])
})

test('a negative P/E earns nothing for cheapness', () => {
  // Without a usable P/E, A is judged on the other four alone; B, equal on those, adds a full mark for being cheapest.
  const r = rank([co('A', { pe: -5, roe: 0.1 }), co('B', { pe: 15 })])
  assert.equal(r[0].ticker, 'B')
})

test("a bank isn't marked down for its debt", () => {
  const [b] = rank([co('BANK', { debt_to_equity: 9 }, 'Financials')])
  assert.equal(b.score, 100)
})

test('negative equity ranks last on debt and has no return on equity', () => {
  const m = metricsFrom({ priceToEarningsRatioTTM: 20, netIncomePerShareTTM: 10.8, shareholdersEquityPerShareTTM: -7.4, netProfitMarginTTM: 0.2, debtToEquityRatioTTM: -4.5, freeCashFlowPerShareTTM: 5 }, 100)
  assert.equal(m.roe, null)
  assert.deepEqual(rank([co('OWES', m), co('HEAVY', { roe: null, debt_to_equity: 9 })]).map((x) => x.ticker), ['HEAVY', 'OWES'])
})

test('return on equity is worked out from the per-share figures', () => {
  assert.equal(metricsFrom({ netIncomePerShareTTM: 5, shareholdersEquityPerShareTTM: 20 }, 1).roe, 0.25)
})

test('the shortlist spreads across sectors', () => {
  const r = rank([...['A', 'B', 'C', 'D', 'E'].map((t) => co(t)), co('X', { roe: 0.01 }, 'Energy')])
  assert.deepEqual(shortlist(r, 4, 3).map((x) => x.ticker), ['A', 'B', 'C', 'X'])
})

test('spare cash is what the buffer and the cards leave', () => {
  assert.equal(spareCash(9_600_000, 1_250_000, 6, 260_000), 1_840_000)
  assert.equal(spareCash(5_000_000, 1_250_000, 6, 0), 0)
})

test('amounts are held to 5% for one company and to the spare cash in all', () => {
  const ideas = [{ ticker: 'VTI', type: 'fund' as const, amount_cents: 900_000 }, { ticker: 'AAPL', type: 'stock' as const, amount_cents: 900_000 }, { ticker: 'V', type: 'stock' as const, amount_cents: 900_000 }]
  assert.deepEqual(capAmounts(ideas, 1_000_000, 3_000_000, { AAPL: 150_000 }).map((i) => i.amount_cents), [900_000, 50_000, 50_000])
  assert.deepEqual(capAmounts(ideas, 0, 3_000_000).map((i) => i.amount_cents), [0, 0, 0])
  assert.equal(capAmounts([{ ticker: 'V', type: 'stock', amount_cents: -5 }], 1_000, 1_000)[0].amount_cents, 0)
})

test('the list has no repeats and only valid tickers', () => {
  const t = [...UNIVERSE, ...FUNDS].map((c) => c.ticker)
  assert.equal(new Set(t).size, t.length)
  assert.ok([...UNIVERSE, ...FUNDS].every((c) => /^[A-Z.]{1,10}$/.test(c.ticker) && c.name && c.sector))
})
