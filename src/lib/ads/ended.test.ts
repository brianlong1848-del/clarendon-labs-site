// Run: npm test. Pins "Ended by schedule": every ad set past its end time and
// no spend for 3+ days reads Ended (not Running), so the rules and the analyst
// never ask Brian to pause a campaign that is already over.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scheduleEnded } from './ended.ts'

const now = Date.parse('2026-12-05T12:00:00-06:00')
const spend = (days: string[]) => days.map((day) => ({ day, spend_cents: 1200 }))

test('YulePick Meta holiday campaign: ad sets ended Nov 30, last spend Nov 30 → Ended', () => {
  const sets = [{ end_time: '2026-11-30T23:59:00-0600', status: 'ACTIVE' }, { end_time: '2026-11-30T23:59:00-0600', status: 'ACTIVE' }]
  assert.equal(scheduleEnded(sets, spend(['2026-11-29', '2026-11-30']), now), '2026-11-30')
})

test('spend in the last 3 days keeps it running', () => {
  const sets = [{ end_time: '2026-12-01T23:59:00-0600' }]
  assert.equal(scheduleEnded(sets, spend(['2026-12-03']), now), null) // Dec 3 is inside Dec 3–5
  assert.equal(scheduleEnded(sets, spend(['2026-12-02']), now), '2026-12-01') // 3 quiet days: Dec 3, 4, 5
})

test('one ad set still scheduled, or with no end time, keeps it running', () => {
  assert.equal(scheduleEnded([{ end_time: '2026-11-30T23:59:00-0600' }, { end_time: '2026-12-24T23:59:00-0600' }], [], now), null)
  assert.equal(scheduleEnded([{ end_time: '2026-11-30T23:59:00-0600' }, { end_time: null }], [], now), null)
  assert.equal(scheduleEnded([], [], now), null)
  assert.equal(scheduleEnded(undefined, [], now), null)
})

test('archived / deleted ad sets do not hold it open', () => {
  assert.equal(scheduleEnded([{ end_time: '2026-11-28T23:59:00-0600' }, { end_time: null, status: 'ARCHIVED' }], [], now), '2026-11-28')
})

test('TikTok ad group times are UTC "YYYY-MM-DD HH:MM:SS"; a run-from-now ad group (null end) keeps it open', () => {
  // Rolligan Thanksgiving: ends Nov 29 05:59:59 UTC = Nov 28 11:59 PM CT; last spend Nov 28.
  assert.equal(scheduleEnded([{ end_time: '2026-11-29 05:59:59' }], spend(['2026-11-28']), now), '2026-11-28')
  assert.equal(scheduleEnded([{ end_time: '2026-11-29 05:59:59' }, { end_time: null }], [], now), null)
  assert.equal(scheduleEnded([{ end_time: '2026-12-31 05:59:59' }], [], now), null)
})
