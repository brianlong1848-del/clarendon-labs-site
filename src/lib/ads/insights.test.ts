// Run: npm test. Pins the 2026-12-23 fix: a quiet window is not a campaign's
// whole life. Finished, Not delivering and Delete all go by the whole run, and
// an unknown whole run claims nothing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, isFinished } from './insights.ts'
import type { CampaignRow } from './campaigns.ts'
import type { Lifetime } from './lifetime.ts'

const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
const row = (over: Partial<CampaignRow>): CampaignRow => ({
  platform: 'tiktok', app_id: 'yulepick', campaign_id: '1882741677458866', name: 'YulePick · Installs · US', objective: 'APP_PROMOTION',
  status: 'paused', created: ago(30), spend_cents: 0, daily: [], ads: [], ...over })
/** The real one: $177.25 and 34,506 impressions, Nov 24–28 2026. */
const YULEPICK: Lifetime = { spend_cents: 17725, impressions: 34506, clicks: 300, installs: 33, first_day: '2026-11-24', last_day: '2026-11-28', source: 'ad_spend' }
const NEVER: Lifetime = { spend_cents: 0, impressions: 0, clicks: 0, source: 'platform' }
const run = (r: CampaignRow) => { const a = analyze([r]); return { insight: a.campaigns[`${r.platform}:${r.campaign_id}`], kinds: a.actions.map((x) => x.kind), actions: a.actions } }

test('$177.25 over its life and $0 in the window is Finished, with no Delete, whatever the status word', () => {
  for (const status of ['paused', 'ended', 'deleted', 'running', 'budget_spent', 'no_funds', 'unknown', undefined]) {
    const { insight, kinds } = run(row({ status, lifetime: YULEPICK }))
    assert.equal(insight.verdict, 'finished', String(status))
    assert.ok(!kinds.includes('delete_campaign'), String(status))
    assert.match(insight.reason, /Nov 24–28/)
    assert.match(insight.reason, /\$177\.25, 34,506 impressions/)
    assert.doesNotMatch(insight.reason, /Too early|never|\$0\b/)
  }
})

test('Finished keeps the window figures in metrics and puts the whole run beside them', () => {
  const { insight } = run(row({ lifetime: YULEPICK }))
  assert.equal(insight.metrics.spend_cents, 0)   // the analytics page adds these up as the range's spend
  assert.equal(insight.whole_run?.spend_cents, 17725)
  assert.equal(insight.whole_run?.cpi_cents, 537)
})

test('waiting to start or in review is not Finished; nor is a campaign paused with spend in the window, except in the weekly report', () => {
  assert.equal(isFinished(row({ status: 'scheduled', lifetime: YULEPICK })), false)
  assert.equal(isFinished(row({ status: 'in_review', lifetime: YULEPICK })), false)
  const paused = row({ status: 'paused', spend_cents: 17725, impressions: 34506, lifetime: YULEPICK })
  assert.equal(isFinished(paused), false)
  assert.equal(isFinished(paused, '2026-11-29'), true)
  assert.equal(isFinished(paused, '2026-11-27'), false)   // it spent after that week closed
})

test('16,163 lifetime impressions and 0 in the window is never Not delivering', () => {
  const life: Lifetime = { spend_cents: 9000, impressions: 16163, clicks: 80, source: 'ad_spend' }
  for (const app_id of ['yulepick', 'rolligan']) for (const status of ['running', 'paused', 'budget_spent']) {
    const { insight, kinds } = run(row({ app_id, status, lifetime: life }))
    assert.notEqual(insight.verdict, 'not_delivering')
    assert.ok(!kinds.includes('widen_audience') && !kinds.includes('delete_campaign'))
  }
})

test('known to have had 0 impressions after 8 days: Not delivering while on, Delete while off', () => {
  const on = run(row({ status: 'running', created: ago(8), lifetime: NEVER }))
  assert.equal(on.insight.verdict, 'not_delivering')
  assert.match(on.insight.reason, /live 8 days, and it has 0 impressions and no spend/)
  assert.deepEqual(run(row({ status: 'paused', created: ago(8.5), lifetime: NEVER })).kinds, ['delete_campaign'])
  assert.deepEqual(run(row({ status: 'paused', created: ago(3), lifetime: NEVER })).kinds, [])
})

test('an unknown whole run: no Not delivering, no Delete, and no zero stated as fact', () => {
  for (const status of ['running', 'paused', 'ended', 'unknown']) {
    const { insight, kinds, actions } = run(row({ status, created: ago(8), lifetime: undefined }))
    assert.notEqual(insight.verdict, 'not_delivering', status)
    assert.notEqual(insight.verdict, 'finished', status)
    assert.ok(!kinds.includes('delete_campaign'), status)
    for (const text of [insight.reason, ...actions.map((a) => a.detail)]) assert.doesNotMatch(text, /\$0\b|\b0 impressions|zero|never/i)
  }
})

test('a new campaign with little so far still reads Too early, on its whole run', () => {
  const life: Lifetime = { spend_cents: 360, impressions: 279, clicks: 2, source: 'window' }
  const { insight } = run(row({ status: 'running', created: ago(0.5), spend_cents: 360, impressions: 279, lifetime: life }))
  assert.equal(insight.verdict, 'too_early')
  assert.match(insight.reason, /\$3\.60 spent and 279 impressions so far/)
})
