// ─── Ad controls: the only place that switches ads on/off or changes budgets ──
//
// SERVER ONLY. Every status (ACTIVE / PAUSED / DELETED / ARCHIVED, TikTok
// ENABLE / DISABLE / DELETE) and daily-budget write the console or Studio makes
// to Meta or TikTok goes through here, and each object changed gets its own
// studio_ad_actions row (see ./changeLog.ts): who, platform, level + object id,
// from → to, source, timestamp — and a 'failed' row with the platform's error
// when the write is refused. src/lib/ads/adWrites.test.ts fails the build if a
// raw status/budget write appears anywhere else.
//
// "from" is read from the platform just before the write (best effort: null
// if the read fails; the write still goes ahead). Creating a new campaign with
// an initial status is not a change and is not routed here.

import { metaGet, metaPost } from './meta'
import { tiktokCall } from '@/lib/analytics/tiktok'
import { rest } from '@/lib/publish/store'
import { adContext, changeRow, type AdChange, type AdLevel } from './changeLog'

type Meta = { app?: string | null; campaign_id?: string | null; reason?: string }

async function logged<T>(c: AdChange, write: () => Promise<T>): Promise<T> {
  const ctx = adContext()
  try {
    const out = await write()
    await insert(changeRow(c, ctx, { ok: true }))
    return out
  } catch (e) {
    await insert(changeRow(c, ctx, { ok: false, error: (e as Error).message ?? String(e) }))
    throw e
  }
}

/** A failed insert never fails the change, but it is loud in the logs. */
async function insert(row: ReturnType<typeof changeRow>) {
  await rest('studio_ad_actions', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) })
    .catch((e) => console.error('[ads/control] change NOT logged:', (e as Error).message, JSON.stringify(row)))
}

// ── Meta ─────────────────────────────────────────────────────────────────────

export type MetaStatus = 'ACTIVE' | 'PAUSED' | 'DELETED' | 'ARCHIVED'

export async function metaSetStatus(id: string, level: Exclude<AdLevel, 'adgroup'>, to: MetaStatus, m: Meta = {}) {
  const from = await metaGet(id, { fields: 'status' }).then((r: { status?: string }) => r.status ?? null).catch(() => null)
  return logged({ platform: 'meta', level, object_id: id, field: 'status', from, to, app: m.app, campaign_id: m.campaign_id, reason: m.reason },
    () => metaPost(id, { status: to }))
}

/** cents. `from` when the caller already read it. */
export async function metaSetBudget(id: string, level: 'campaign' | 'adset', cents: number, m: Meta & { from?: number | null } = {}) {
  const from = m.from !== undefined ? m.from
    : await metaGet(id, { fields: 'daily_budget' }).then((r: { daily_budget?: string }) => (r.daily_budget ? Number(r.daily_budget) : null)).catch(() => null)
  return logged({ platform: 'meta', level, object_id: id, field: 'daily_budget', from, to: cents, app: m.app, campaign_id: m.campaign_id, reason: m.reason },
    () => metaPost(id, { daily_budget: String(cents) }))
}

// ── TikTok ───────────────────────────────────────────────────────────────────

export type TikTokStatus = 'ENABLE' | 'DISABLE' | 'DELETE'
type TtLevel = 'campaign' | 'adgroup' | 'ad'
const TT_PATH: Record<TtLevel, { get: string; set: string; ids: string; id: string }> = {
  campaign: { get: '/campaign/get/', set: '/campaign/status/update/', ids: 'campaign_ids', id: 'campaign_id' },
  adgroup: { get: '/adgroup/get/', set: '/adgroup/status/update/', ids: 'adgroup_ids', id: 'adgroup_id' },
  ad: { get: '/ad/get/', set: '/ad/status/update/', ids: 'ad_ids', id: 'ad_id' },
}

async function tiktokRead(advertiserId: string, level: TtLevel, id: string, field: 'operation_status' | 'budget') {
  const p = TT_PATH[level]
  const r = await tiktokCall(p.get, { query: { advertiser_id: advertiserId, filtering: JSON.stringify({ [p.ids]: [id] }), fields: JSON.stringify([p.id, field]) } }).catch(() => null)
  return r?.list?.[0]?.[field] ?? null
}

export async function tiktokSetStatus(advertiserId: string, id: string, level: TtLevel, to: TikTokStatus, m: Meta = {}) {
  const p = TT_PATH[level]
  const from = await tiktokRead(advertiserId, level, id, 'operation_status')
  return logged({ platform: 'tiktok', level, object_id: id, field: 'status', from, to, app: m.app, campaign_id: m.campaign_id, reason: m.reason, extra: { advertiser_id: advertiserId } },
    () => tiktokCall(p.set, { method: 'POST', body: { advertiser_id: advertiserId, [p.ids]: [id], operation_status: to } }))
}

/** cents. `from` when the caller already read it. */
export async function tiktokSetBudget(advertiserId: string, id: string, level: 'campaign' | 'adgroup', cents: number, m: Meta & { from?: number | null } = {}) {
  const from = m.from !== undefined ? m.from
    : await tiktokRead(advertiserId, level, id, 'budget').then((b) => (b == null ? null : Math.round(Number(b) * 100)))
  const body = level === 'campaign'
    ? { advertiser_id: advertiserId, campaign_id: id, budget: cents / 100 }
    : { advertiser_id: advertiserId, adgroup_id: id, budget: cents / 100, budget_mode: 'BUDGET_MODE_DAY' }
  return logged({ platform: 'tiktok', level, object_id: id, field: 'daily_budget', from, to: cents, app: m.app, campaign_id: m.campaign_id, reason: m.reason, extra: { advertiser_id: advertiserId } },
    () => tiktokCall(`/${level}/budget/update/`, { method: 'POST', body }))
}
