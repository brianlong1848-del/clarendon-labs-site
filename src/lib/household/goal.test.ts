// Run: npm test. Pins the maths behind "double our investments".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { goalPlan, goalPlans, monthsLeft } from './goal.ts'

const now = new Date('2026-12-26T12:00:00Z')
const goal = { name: 'Double', target_cents: 4_800_000, by: '2027-12', measure: 'investments' as const }

test('doubling in a year: what saving and growth each have to do', () => {
  const p = goalPlan(goal, 2_400_000, now)!
  assert.equal(p.months, 12)
  assert.equal(p.gap_cents, 2_400_000)
  assert.equal(p.monthly_flat_cents, 200_000)
  assert.ok(Math.abs(p.return_alone_pct! - 100) < 1e-9)
  // Adding the 7% figure every month really lands on the target.
  let v = 2_400_000
  for (let m = 0; m < 12; m++) v = v * 1.07 ** (1 / 12) + p.monthly_growth_cents
  assert.ok(Math.abs(v - goal.target_cents) < 20, String(v))
})

test('a goal already met needs nothing', () => {
  const p = goalPlan(goal, 5_000_000, now)!
  assert.equal(p.gap_cents + p.monthly_flat_cents + p.monthly_growth_cents, 0)
  assert.equal(p.return_alone_pct, 0)
})

test('no invested money yet: no return to quote', () => {
  assert.equal(goalPlan(goal, 0, now)!.return_alone_pct, null)
})

test('months left', () => {
  assert.equal(monthsLeft('2026-12', now), 1)
  assert.equal(monthsLeft('2027-02-15', now), 2)
  assert.equal(monthsLeft('2026-11', now), null)
})

test('other goals, and goals without a date, are left alone', () => {
  assert.deepEqual(goalPlans([{ name: 'Kitchen', target_cents: 1, by: '2027-05' }, { ...goal, by: null }], 1, now), [])
  assert.deepEqual(goalPlans(undefined, 1, now), [])
})
