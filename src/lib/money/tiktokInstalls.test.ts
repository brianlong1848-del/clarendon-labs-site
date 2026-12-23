// Run: npm test. Each app's TikTok installs come from one count: TikTok's own,
// or SKAN for Borea (no TikTok SDK). Neither fills in for the other.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tiktokInstalls } from './tiktokInstalls.ts'

const day = (app_install: unknown, skan_app_install: unknown) => ({ app_install, skan_app_install })

test('a day with 0 of TikTok’s own installs and 5 from SKAN is 0', () => {
  for (const app of ['yulepick', 'rolligan', 'gagorder', null]) assert.equal(tiktokInstalls(app, day('0', '5')), 0)
})
test('a day with both keeps TikTok’s own count', () => {
  assert.equal(tiktokInstalls('yulepick', day('3', '5')), 3)
})
test('days add up to TikTok’s own total', () => {
  assert.equal([day('30', '12'), day('0', '5'), day('3', '0')].reduce((t, d) => t + tiktokInstalls('yulepick', d), 0), 33)
})
test('Borea uses SKAN', () => {
  assert.equal(tiktokInstalls('borea', day('0', '5')), 5)
})
test('Borea never adds the two or falls back to TikTok’s own count', () => {
  assert.equal(tiktokInstalls('borea', day('3', '5')), 5)
  assert.equal(tiktokInstalls('borea', day('3', '0')), 0)
})
test('a missing or unreadable count is 0', () => {
  assert.equal(tiktokInstalls('yulepick', {}), 0)
  assert.equal(tiktokInstalls('yulepick', day('-', '5')), 0)
  assert.equal(tiktokInstalls('borea', day('3', undefined)), 0)
})
