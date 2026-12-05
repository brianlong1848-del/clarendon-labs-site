// Run: npm test. Pins the all-time numbers behind the Apps tiles: non-USD App
// Store proceeds are converted (not dropped) the way the Money revenue sync
// does, the all-time sum starts at the app's first month, and the three
// channels add up.
import { test } from 'node:test'
import assert from 'node:assert/strict'

globalThis.fetch = (async (input: string | URL) => {
  const url = String(input)
  if (url.includes('2026-12-04') && url.includes('jsdelivr')) {
    return new Response(JSON.stringify({ date: '2026-12-04', usd: Object.fromEntries([['eur', 0.8], ['mxn', 20], ...Array.from({ length: 30 }, (_, i) => [`x${i}`, 1])]) }))
  }
  return new Response('not found', { status: 404 })
}) as typeof fetch

const { convertRows, tally, sumAllTime } = await import('./appstore.ts')
const { combineAllTime, websiteTotals } = await import('./allTime.ts')
type Row = import('./appstore.ts').Row

const APP = '111', SKU = 'app.sku'
const row = (o: Partial<Row>): Row => ({ appleId: APP, parent: '', type: '1F', units: 1, proceeds: 0, currency: 'USD', country: 'US', ...o })

test('non-USD proceeds are converted at the day’s rate, not counted as 0', async () => {
  const rows = await convertRows([
    row({ units: 3 }),                                                              // three free installs
    row({ appleId: '900', parent: SKU, type: 'IA1', proceeds: 3.49, currency: 'EUR', country: 'DE' }),
    row({ appleId: '900', parent: SKU, type: 'IA1', proceeds: 40.6, currency: 'MXN', country: 'MX' }),
    row({ appleId: '900', parent: SKU, type: 'IA1', proceeds: 2.0, currency: 'USD' }),
  ], '2026-12-04')
  assert.ok(Array.isArray(rows))
  const other = new Set<string>()
  const t = tally(rows as Row[], APP, SKU, other)
  assert.equal(t.installs, 3)
  // 3.49 / 0.8 = 4.36 · 40.6 / 20 = 2.03 · + 2.00
  assert.equal(Math.round(t.proceeds * 100), 839)
  assert.deepEqual([...other], [])
})

test('a currency with no rate is left out and reported', async () => {
  const rows = await convertRows([row({ appleId: '900', parent: SKU, type: 'IA1', proceeds: 500, currency: 'ZZZ' }), row({ proceeds: 1.5 })], '2026-12-04')
  const other = new Set<string>()
  const t = tally(rows as Row[], APP, SKU, other)
  assert.equal(t.proceeds, 1.5)
  assert.deepEqual([...other], ['ZZZ'])
})

test('rows of other apps stay out', async () => {
  const rows = await convertRows([row({ appleId: '222', proceeds: 9, currency: 'EUR' }), row({ appleId: '901', parent: 'other.sku', proceeds: 5 })], '2026-12-04')
  assert.deepEqual(tally(rows as Row[], APP, SKU, new Set()), { installs: 0, redownloads: 0, updates: 0, proceeds: 0 })
})

test('all time sums every month and starts at the first one with anything in it', () => {
  const t = sumAllTime([
    { month: '2025-11', installs: 0, proceeds: 0 }, { month: '2026-07', installs: 40, proceeds: 2.79 },
    { month: '2026-08', installs: 12, proceeds: 0 }, { month: '2026-12', installs: 5, proceeds: 1.85 },
  ])
  assert.deepEqual(t, { installs: 57, proceeds: 4.64, since: '2026-07' })
  assert.deepEqual(sumAllTime([{ month: '2026-12', installs: 0, proceeds: 0 }]), { installs: 0, proceeds: 0 })
})

test('channels add up; since is the earliest month; missing channels are absent', () => {
  const web = websiteTotals([
    { app_slug: 'gagorder', period: '2026-11-20', proceeds_cents: 262 }, { app_slug: 'gagorder', period: '2026-12-01', proceeds_cents: 262 },
    { app_slug: null, period: '2026-12-01', proceeds_cents: 999 },
  ])
  assert.deepEqual(web, { gagorder: { installs: 0, proceeds: 5.24, since: '2026-11' } })
  assert.deepEqual(
    combineAllTime({ apple: { installs: 310, proceeds: 15.48, since: '2026-07' }, play: { installs: 9, proceeds: 0, since: '2026-11' }, website: web.gagorder }),
    { installs: 319, proceeds: 20.72, since: '2026-07', apple: 15.48, play: 0, website: 5.24 },
  )
  assert.deepEqual(combineAllTime({ apple: { installs: 4, proceeds: 0 } }), { installs: 4, proceeds: 0, since: null, apple: 0 })
  assert.equal(combineAllTime({ apple: undefined, play: null }), undefined)
})
