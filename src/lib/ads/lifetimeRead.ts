// ─── Reading each campaign's whole run (2026-12-23) ──────────────────────────
//
// SERVER ONLY. Puts `lifetime` on the Campaigns rows from ad_spend (the nightly
// sync), and asks the ad platform for lifetime totals only for the campaigns
// ad_spend can't settle. What counts as known is decided in ./lifetime.ts.
// Read-only, and never throws: a source that fails leaves the figure unknown.

import type { SupabaseClient } from '@supabase/supabase-js'
import { tiktokAdvertiserId, tiktokCached, tiktokToken } from '@/lib/analytics/tiktok'
import { tiktokLifetimeByCampaign, tiktokTimeZone } from '@/lib/money/adSpend'
import { studioDb } from '@/lib/money/studioDb'
import type { CampaignRow, DateWindow } from './campaigns'
import { lifetimeOf, needsPlatform, windowIsWholeLife, type PlatformTotal, type StoredDay } from './lifetime'
import { adAccountId, metaCampaignInfo, metaConfigured, metaLifetimeByCampaign, metaTimeZone } from './meta'
import { commonWeek, LAST_ZONE, quietCampaigns, quietSince, type SpendDay, type Week } from './weekly'

type Row = StoredDay & { platform: string; campaign_id: string }
/** One page of ad_spend rows for these campaigns, from `offset`. Throws when the read fails. */
export type SpendReader = (ids: string[], offset: number) => Promise<Row[]>

const COLS = 'platform,campaign_id,day,spend_cents,impressions,clicks,installs'
const PAGE = 1000

/** Through the service role (cron, Console). */
export const spendForService: SpendReader = async (ids, offset) => {
  const db = studioDb()
  if (!db) throw new Error('Studio DB env missing')
  const r = await db.select<Row[]>('ad_spend', `select=${COLS}&owner_id=eq.${db.owner}&campaign_id=in.(${ids.map(encodeURIComponent).join(',')})&order=day,platform,campaign_id&limit=${PAGE}&offset=${offset}`)
  if (!r.ok) throw new Error(r.error)
  return r.data ?? []
}
/** Through the signed-in session (RLS applies). */
export const spendForSession = (sb: SupabaseClient): SpendReader => async (ids, offset) => {
  const r = await sb.from('ad_spend').select(COLS).in('campaign_id', ids).order('day').order('platform').order('campaign_id').range(offset, offset + PAGE - 1)
  if (r.error) throw new Error(r.error.message)
  return (r.data ?? []) as Row[]
}

/** Every stored day of these campaigns, or undefined when any page fails: part of a run must not pass for all of it. */
async function storedDays(read: SpendReader, ids: string[]): Promise<Map<string, StoredDay[]> | undefined> {
  const out = new Map<string, StoredDay[]>()
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const some = ids.slice(i, i + 100)
      // Until an empty page: the server may cap pages below PAGE.
      for (let offset = 0; ;) {
        const rows = await read(some, offset)
        if (!rows.length) break
        for (const r of rows) {
          const key = `${r.platform}:${r.campaign_id}`
          out.set(key, [...(out.get(key) ?? []), { day: String(r.day).slice(0, 10), spend_cents: Number(r.spend_cents) || 0,
            impressions: r.impressions == null ? null : Number(r.impressions), clicks: r.clicks == null ? null : Number(r.clicks), installs: r.installs == null ? null : Number(r.installs) }])
        }
        offset += rows.length
      }
    }
    return out
  } catch (e) {
    console.error(`[insights] whole-run spend not read: ${(e as Error).message}`)
    return undefined
  }
}

const HOUR = 60 * 60_000
type Totals = Record<string, Exclude<PlatformTotal, 'none'>>
/** The platform's lifetime totals for the account a row is on; undefined when it can't be asked or doesn't answer. */
async function platformTotals(r: CampaignRow): Promise<Totals | undefined> {
  try {
    if (r.platform === 'meta') return metaConfigured() ? await tiktokCached('lifetime:meta', false, metaLifetimeByCampaign, HOUR) : undefined
    const adv = r.app_id ? tiktokAdvertiserId(r.app_id) : undefined
    return adv && tiktokToken() ? await tiktokCached(`lifetime:${adv}`, false, () => tiktokLifetimeByCampaign(adv), HOUR) : undefined
  } catch (e) {
    console.error(`[insights] lifetime totals (${r.platform}) not read: ${(e as Error).message}`)
    return undefined
  }
}

/** Sets `lifetime` on each row (in place). `window` = the dates the rows' own figures cover. */
export async function attachLifetime(rows: CampaignRow[], window: DateWindow, read: SpendReader): Promise<void> {
  if (!rows.length) return
  const stored = await storedDays(read, Array.from(new Set(rows.map((r) => r.campaign_id))))
  const today = new Date().toISOString().slice(0, 10)
  await Promise.all(rows.map(async (r) => {
    const days = stored && (stored.get(`${r.platform}:${r.campaign_id}`) ?? [])
    // Reports leave deleted campaigns out, so an empty window says nothing about one.
    const wholeLife = r.status !== 'deleted' && windowIsWholeLife(r.created, window, today)
    const totals = needsPlatform(days) && !wholeLife ? await platformTotals(r) : undefined
    r.lifetime = lifetimeOf({ stored: days, platform: totals && (totals[r.campaign_id] ?? 'none'), live: r, wholeLife })
  }))
}

/** The last full Monday–Sunday for one app: over in its TikTok account's zone and in the shared Meta account's. */
export async function reportWeek(appId: string, now = new Date()): Promise<Week> {
  const zone = (key: string, fn: () => Promise<string | undefined>) => tiktokCached(`tz:${key}`, false, fn, 24 * HOUR).then((z) => z ?? LAST_ZONE, () => LAST_ZONE)
  const adv = tiktokAdvertiserId(appId)
  return commonWeek(now, await Promise.all([
    ...(adv && tiktokToken() ? [zone(adv, () => tiktokTimeZone(adv))] : []),
    ...(metaConfigured() ? [zone('meta', metaTimeZone)] : []),
  ]))
}

/** Weekly report only: rows for Meta campaigns that went quiet before their wrap-up (see quietCampaigns).
 *  Call it only when Meta answered for the week. Throws when ad_spend can't be read. */
export async function quietMetaRows(appId: string, week: Week, rows: CampaignRow[], wrapped: Map<string, string>): Promise<CampaignRow[]> {
  const db = studioDb()
  if (!db) throw new Error('Studio DB env missing')
  const r = await db.select<SpendDay[]>('ad_spend', `select=campaign_id,campaign_name,day,spend_cents&owner_id=eq.${db.owner}&platform=eq.meta&app_slug=eq.${encodeURIComponent(appId)}&spend_cents=gt.0&day=gte.${quietSince(week)}&order=day.desc&limit=${PAGE}`)
  if (!r.ok) throw new Error(r.error)
  const quiet = quietCampaigns(r.data ?? [], week, new Set(rows.map((x) => `${x.platform}:${x.campaign_id}`)), wrapped)
  if (!quiet.length) return []
  const info = await metaCampaignInfo().catch(() => null)
  return quiet.map((q) => {
    const i = info?.get(q.campaign_id)
    return { platform: 'meta', app_id: appId, campaign_id: q.campaign_id, name: i?.name ?? q.name, objective: i?.objective, status: i?.status, status_detail: i?.effective_status,
      budget_daily_cents: i?.daily_budget_cents, created: i?.created_time, started: i?.start_time, spend_cents: 0, impressions: 0, clicks: 0, daily: [], ads: [],
      url: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${adAccountId()}&selected_campaign_ids=${q.campaign_id}` }
  })
}
