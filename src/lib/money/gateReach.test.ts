// Run: npm test. Pins YulePick gate step 2 (share of new installs that create
// or join an exchange within 7 days), computed from app_events rows.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reachFromEvents, reachStep, type ReachEvent } from './gateReach.ts'

const ev = (user_id: string, name: string, platform: string, created_at: string): ReachEvent => ({ user_id, name, platform, created_at })
const LABEL = '≥1 in 5 new installs create or join an exchange (7 days)'

test('cohort is first-seen in the 7 days ending 7 days ago; reach is within 7 days', () => {
  const rows = [
    ev('a', 'app_open', 'ios', '2026-11-22T15:00:00Z'), ev('a', 'exchange_created', 'ios', '2026-11-23T15:00:00Z'), // in, reached
    ev('b', 'app_open', 'android', '2026-11-28T20:00:00Z'), ev('b', 'joined', 'web', '2026-12-04T20:00:00Z'),        // in, reached on web
    ev('c', 'app_open', 'ios', '2026-11-25T15:00:00Z'), ev('c', 'exchange_created', 'ios', '2026-12-03T15:00:00Z'),  // in, too late (8 days)
    ev('d', 'app_open', 'ios', '2026-11-26T15:00:00Z'),                                                              // in, never
    ev('e', 'app_open', 'ios', '2026-11-12T15:00:00Z'), ev('e', 'app_open', 'ios', '2026-11-24T15:00:00Z'),          // first seen earlier: out
    ev('f', 'app_open', 'web', '2026-11-24T15:00:00Z'), ev('f', 'exchange_created', 'web', '2026-11-24T16:00:00Z'),  // web-only: not an install
    ev('g', 'app_open', 'ios', '2026-11-29T15:00:00Z'), ev('g', 'exchange_created', 'ios', '2026-11-29T16:00:00Z'),  // too recent: out
    ev('h', 'app_open', 'ios', '2026-11-22T05:30:00Z'),                                                              // Nov 21 in Chicago: out
  ]
  const r = reachFromEvents(rows, '2026-12-05')
  assert.deepEqual(r, { from: '2026-11-22', to: '2026-11-28', cohort: 4, reached: 2 })
})

test('step: done at 1 in 5 with enough installs; todo below target or with too few', () => {
  const ok = reachStep({ from: '2026-11-22', to: '2026-11-28', cohort: 246, reached: 112 }, LABEL)
  assert.equal(ok.state, 'done')
  assert.equal(ok.value, '46% (112 of 246)')
  assert.equal(ok.label, LABEL)
  assert.equal(reachStep({ from: 'x', to: 'y', cohort: 100, reached: 19 }, LABEL).state, 'todo')
  assert.equal(reachStep({ from: 'x', to: 'y', cohort: 100, reached: 20 }, LABEL).state, 'done')
  const few = reachStep({ from: 'x', to: 'y', cohort: 10, reached: 9 }, LABEL)
  assert.equal(few.state, 'todo')
  assert.match(few.note, /Too few/)
  assert.equal(reachStep({ from: 'x', to: 'y', cohort: 0, reached: 0 }, LABEL).value, 'no new installs')
})
