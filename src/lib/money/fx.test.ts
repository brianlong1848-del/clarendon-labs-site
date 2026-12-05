// Run: npm test. Pins the FX helper: converts at the sale day's table, walks
// back to the last published day, merges per currency, and returns null (never
// a guess) when no source has the currency.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const served: string[] = []
globalThis.fetch = (async (input: string | URL) => {
  const url = String(input)
  served.push(url)
  // 2026-12-04 is published; 2026-12-05 isn't yet (404 everywhere).
  if (url.includes('2026-12-04') && url.includes('jsdelivr')) {
    return new Response(JSON.stringify({ date: '2026-12-04', usd: Object.fromEntries([['eur', 0.8], ['mxn', 20], ...Array.from({ length: 30 }, (_, i) => [`x${i}`, 1])]) }))
  }
  return new Response('not found', { status: 404 })
}) as typeof fetch

const { addFx, toUsd, usdRate } = await import('./fx.ts')

test('converts at the day’s rate', async () => {
  const c = await toUsd(3.99, 'EUR', '2026-12-04')
  assert.equal(c?.usd, 4.99) // 3.99 / 0.8 = 4.9875
  assert.equal(c?.rate.rateDay, '2026-12-04')
})

test('USD is identity, no fetch', async () => {
  const before = served.length
  assert.equal((await usdRate('usd', '2026-12-04'))?.perUsd, 1)
  assert.equal(served.length, before)
})

test('an unpublished day falls back to the previous published one', async () => {
  const r = await usdRate('MXN', '2026-12-05')
  assert.equal(r?.perUsd, 20)
  assert.equal(r?.rateDay, '2026-12-04')
})

test('addFx merges per currency and returns null for an unknown currency', async () => {
  const parts: Parameters<typeof addFx>[0] = []
  assert.equal(await addFx(parts, 'MXN', 89, 1, '2026-12-04'), 4.45)
  assert.equal(await addFx(parts, 'mxn', 11, 1, '2026-12-04'), 0.55)
  assert.deepEqual(parts, [{ currency: 'MXN', amount: 100, usd: 5, units: 2, rate_day: '2026-12-04', rate: 20 }])
  assert.equal(await addFx(parts, 'ZZZ', 5, 1, '2026-12-04'), null)
  assert.equal(parts.length, 1)
})
