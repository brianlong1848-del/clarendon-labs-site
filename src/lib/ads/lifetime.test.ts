// Run: npm test. Pins "known vs unknown" for a campaign's whole run: no rows in
// ad_spend is not a zero, and the live window can only raise the figures.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lifetimeOf, needsPlatform, windowIsWholeLife, type StoredDay } from './lifetime.ts'

const day = (d: string, spend_cents: number, impressions: number | null, installs = 0): StoredDay => ({ day: d, spend_cents, impressions, clicks: 1, installs })
const empty = { spend_cents: 0, daily: [] }

test('unknown stays unknown: no rows, a failed read or a failed platform report is never 0', () => {
  assert.equal(lifetimeOf({ stored: [], live: empty }), undefined)
  assert.equal(lifetimeOf({ stored: undefined, live: empty }), undefined)
  // A live window alone is only part of a run.
  assert.equal(lifetimeOf({ stored: [], live: { spend_cents: 500, impressions: 40, daily: [{ day: '2026-12-14', spend_cents: 500, impressions: 40 }] } }), undefined)
})

test('never delivered is known when the platform answers without the campaign, or the window is its whole life', () => {
  for (const known of [{ platform: 'none' as const }, { wholeLife: true }]) {
    const l = lifetimeOf({ stored: [], live: empty, ...known })!
    assert.equal(l.impressions, 0)
    assert.equal(l.spend_cents, 0)
    assert.equal(l.last_day, undefined)
  }
})

test('the live window never lowers the whole run, and a day in both is counted once', () => {
  const stored = [day('2026-12-13', 1000, 900, 2), day('2026-12-14', 300, 200, 1)]   // Dec 14 synced half way
  const l = lifetimeOf({ stored, live: { spend_cents: 1500, impressions: 1100, daily: [{ day: '2026-12-14', spend_cents: 800, impressions: 600 }, { day: '2026-12-15', spend_cents: 700, impressions: 500 }] } })!
  assert.equal(l.spend_cents, 1000 + 800 + 700)
  assert.equal(l.impressions, 900 + 600 + 500)
  assert.equal(l.installs, 3)
  assert.deepEqual([l.first_day, l.last_day], ['2026-12-13', '2026-12-15'])
  // The daily series failed to load but the window's total is there.
  assert.equal(lifetimeOf({ stored: [day('2026-12-14', 300, 200)], live: { spend_cents: 800, impressions: 600, daily: [] } })!.spend_cents, 800)
})

test('a day with spend but no impressions stored leaves impressions unknown until the platform fills them in', () => {
  const stored = [day('2026-09-25', 2000, null)]
  assert.equal(needsPlatform(stored), true)
  const l = lifetimeOf({ stored, live: empty })!
  assert.equal(l.spend_cents, 2000)
  assert.equal(l.impressions, undefined)
  assert.equal(lifetimeOf({ stored, platform: { spend_cents: 2000, impressions: 5000, clicks: 3 }, live: empty })!.impressions, 5000)
})

test('the window is the whole life only when it reaches today and starts before the campaign did', () => {
  const w = { start: '2026-12-01', end: '2026-12-23' }
  assert.equal(windowIsWholeLife('2026-12-10 08:00:00', w, '2026-12-23'), true)
  assert.equal(windowIsWholeLife('2026-12-01 02:00:00', w, '2026-12-23'), false)   // still Nov 30 in the account's zone
  assert.equal(windowIsWholeLife('2026-12-10 08:00:00', w, '2026-12-24'), false)   // the weekly report's week stops before today
  assert.equal(windowIsWholeLife(undefined, w, '2026-12-23'), false)
})
