// Run: npm test. Pins when the advisor cron (13:00 UTC daily) writes a brief.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dueKind } from './schedule.ts'

const at = (d: string) => new Date(`${d}T13:18:00Z`)

test('default: every weekday, once a day, not at weekends', () => {
  assert.equal(dueKind(null, '2026-12-23T13:18:00Z', at('2026-12-24')), 'daily')
  assert.equal(dueKind(null, '2026-12-24T13:18:00Z', at('2026-12-24')), null)
  assert.equal(dueKind(null, null, at('2026-12-26')), null) // Saturday
  assert.equal(dueKind(null, null, at('2026-12-27')), null) // Sunday
})

test('a late-evening Central run counts for its own day', () => {
  assert.equal(dueKind(null, '2026-12-24T03:00:00Z', at('2026-12-24')), 'daily') // 21:00 on the 23rd, Central
})

test('weekly: only on its day, at most once in six days', () => {
  const weekly = { cadence: 'weekly' as const, weekday: 1 }
  assert.equal(dueKind(weekly, '2026-12-21T13:18:00Z', at('2026-12-28')), 'weekly')
  assert.equal(dueKind(weekly, '2026-12-21T13:18:00Z', at('2026-12-24')), null)
  assert.equal(dueKind(weekly, '2026-12-25T13:18:00Z', at('2026-12-28')), null)
})
