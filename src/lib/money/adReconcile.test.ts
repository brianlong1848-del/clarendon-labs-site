// Run: npm test. Pins the ad-spend reconciliation: more than $1 between a
// platform's lifetime total and ad_spend is flagged, in-app (ledger) accounts
// are only flagged when the platform spent more than the ledger bought, and
// one notification names every account that is off.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconcile, reconcileNotice, type LifetimeAccount } from './adReconcile.ts'

const tiktok = (lifetime: number | null): LifetimeAccount => ({ platform: 'tiktok', advertiser_id: '7652176811786387473', label: 'TikTok · Rolligan', lifetime_cents: lifetime })

test('the missing July campaign is flagged: $477.21 on TikTok, $277.21 in ad_spend', () => {
  const [r] = reconcile([tiktok(47721)], [{ platform: 'tiktok', advertiser_id: '7652176811786387473', spend_cents: 27721 }])
  assert.equal(r.held_cents, 27721)
  assert.equal(r.diff_cents, 20000)
  assert.equal(r.off, true)
})

test('within $1 is fine, a cent over is not, in either direction', () => {
  const stored = [{ platform: 'tiktok', advertiser_id: '7652176811786387473', spend_cents: 47721 }]
  assert.equal(reconcile([tiktok(47821)], stored)[0].off, false)
  assert.equal(reconcile([tiktok(47822)], stored)[0].off, true)
  assert.equal(reconcile([tiktok(47620)], stored)[0].off, true)
})

test('rows for one account add up, and another platform with the same id does not count', () => {
  const [r] = reconcile([tiktok(300)], [
    { platform: 'tiktok', advertiser_id: '7652176811786387473', spend_cents: 100 },
    { platform: 'tiktok', advertiser_id: '7652176811786387473', spend_cents: 200 },
    { platform: 'meta', advertiser_id: '7652176811786387473', spend_cents: 999 },
  ])
  assert.equal(r.held_cents, 300)
  assert.equal(r.off, false)
})

test('an unreadable lifetime is reported, never flagged', () => {
  const [r] = reconcile([{ ...tiktok(null), error: 'no permission' }], [])
  assert.equal(r.diff_cents, null)
  assert.equal(r.off, false)
})

test('an account with no ad_spend rows at all is off by its whole lifetime', () => {
  const [r] = reconcile([tiktok(5000)], [])
  assert.equal(r.diff_cents, 5000)
  assert.equal(r.off, true)
})

test('in-app account: compared with the ledger, flagged only when the platform spent more', () => {
  const acct = (lifetime: number): LifetimeAccount => ({ platform: 'meta', advertiser_id: '863234690988067', label: 'Meta · in-app', lifetime_cents: lifetime, against: 'ledger', ledger_cents: 23112 })
  const stored = [{ platform: 'meta', advertiser_id: '863234690988067', spend_cents: 999999 }]
  assert.equal(reconcile([acct(20000)], stored)[0].held_cents, 23112)
  assert.equal(reconcile([acct(20000)], stored)[0].off, false)
  assert.equal(reconcile([acct(23300)], stored)[0].off, true)
})

test('one notice for everything that is off, deduped per day and set of accounts', () => {
  const rows = reconcile(
    [tiktok(47721), { platform: 'meta', advertiser_id: '1', label: 'Meta · Clarendon Labs', lifetime_cents: 54000 }, { platform: 'apple', advertiser_id: '2', label: 'Apple Ads', lifetime_cents: 8286 }],
    [{ platform: 'tiktok', advertiser_id: '7652176811786387473', spend_cents: 27721 }, { platform: 'meta', advertiser_id: '1', spend_cents: 53901 }, { platform: 'apple', advertiser_id: '2', spend_cents: 8286 }])
  const n = reconcileNotice(rows, '2026-12-05')!
  assert.equal(n.title, 'Ad spend is off by $200.00')
  assert.equal(n.body, 'TikTok · Rolligan: platform $477.21, Money $277.21')
  assert.equal(n.dedupe, 'ad-reconcile:2026-12-05:tiktok:7652176811786387473')
  assert.equal(reconcileNotice(reconcile([tiktok(27721)], [{ platform: 'tiktok', advertiser_id: '7652176811786387473', spend_cents: 27721 }]), '2026-12-05'), null)
})

// ── In-app boosts and ad production from the ledger (the 2026-12-05 rows) ──
import { buildAdExtras } from './adExtras.ts'
const LEDGER = [
  { posted_on: '2026-07-05', app_slug: 'rolligan', kind: 'production' as const, merchant: 'Creatify', amount_cents: 9900 },
  { posted_on: '2026-09-23', app_slug: null, kind: 'production' as const, merchant: 'Runway', amount_cents: 4025 },
  { posted_on: '2026-09-25', app_slug: 'borea', kind: 'boost' as const, merchant: 'TikTok Promote (via App Store)', amount_cents: 3513 },
  { posted_on: '2026-09-25', app_slug: 'gagorder', kind: 'boost' as const, merchant: 'Meta ads (via App Store)', amount_cents: 8827 },
  { posted_on: '2026-09-26', app_slug: null, kind: 'boost' as const, merchant: 'Meta ads (via App Store)', amount_cents: 14285 },
]

test('boosts and production are separate totals, per app, with no-app rows under shared', () => {
  const x = buildAdExtras(LEDGER)
  assert.equal(x.boost_cents, 26625)
  assert.equal(x.production_cents, 13925)
  assert.deepEqual(x.by_app.gagorder, { boost_cents: 8827, production_cents: 0 })
  assert.deepEqual(x.by_app.shared, { boost_cents: 14285, production_cents: 4025 })
  assert.deepEqual(x.by_app.rolligan, { boost_cents: 0, production_cents: 9900 })
  assert.equal(x.boosts[0].day, '2026-09-26')
})

test('rows before the window are left out', () => {
  const x = buildAdExtras(LEDGER, '2026-09-24')
  assert.equal(x.boost_cents, 26625)
  assert.equal(x.production_cents, 0)
  assert.equal(x.by_app.rolligan, undefined)
})
