// Run: npm test. The studio_ad_actions row each ad on/off or budget change writes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adContext, changeRow, sourceFrom, withAdContext, type AdChange } from './changeLog.ts'

const pause: AdChange = {
  platform: 'meta', level: 'ad', object_id: '120254435781970237', field: 'status', from: 'ACTIVE', to: 'PAUSED',
  app: 'rolligan', campaign_id: '120254435781980237', reason: 'pause',
}

test('a status change row carries who, what, level, from → to, source', () => {
  const row = changeRow(pause, { actor: 'admin@example.com', source: 'studio' }, { ok: true })
  assert.deepEqual(row, {
    app: 'rolligan', platform: 'meta', action_type: 'set_status', campaign_id: '120254435781980237',
    level: 'ad', object_id: '120254435781970237', from_value: 'ACTIVE', to_value: 'PAUSED',
    actor: 'admin@example.com', source: 'studio', status: 'done', error: null,
    source_ids: { field: 'status', reason: 'pause' },
  })
})

test('a budget change logs cents as text; unknown from is null; campaign level fills campaign_id', () => {
  const row = changeRow({ platform: 'tiktok', level: 'campaign', object_id: 'c1', field: 'daily_budget', from: null, to: 2000, extra: { advertiser_id: 'a1' } },
    { actor: null, source: 'web' }, { ok: true })
  assert.equal(row.action_type, 'set_budget')
  assert.equal(row.campaign_id, 'c1')
  assert.equal(row.from_value, null)
  assert.equal(row.to_value, '2000')
  assert.deepEqual(row.source_ids, { field: 'daily_budget', advertiser_id: 'a1' })
})

test('a refused write is logged as failed with the platform error', () => {
  const row = changeRow(pause, { actor: 'admin@example.com', source: 'web' }, { ok: false, error: 'Permissions error' })
  assert.equal(row.status, 'failed')
  assert.equal(row.error, 'Permissions error')
})

test('source: Studio header → studio, anything else → web', () => {
  assert.equal(sourceFrom('ios'), 'studio')
  assert.equal(sourceFrom('studio'), 'studio')
  assert.equal(sourceFrom(null), 'web')
  assert.equal(sourceFrom(''), 'web')
  assert.equal(sourceFrom('android'), 'web')
})

test('context: changes made outside a route log as system; inside, the route actor reaches nested awaits', async () => {
  assert.deepEqual(adContext(), { actor: null, source: 'system' })
  const seen = await withAdContext({ actor: 'admin@example.com', source: 'studio' }, async () => {
    await new Promise((r) => setTimeout(r, 1))
    return (async () => { await Promise.resolve(); return adContext() })()
  })
  assert.deepEqual(seen, { actor: 'admin@example.com', source: 'studio' })
  assert.deepEqual(adContext(), { actor: null, source: 'system' })
})
