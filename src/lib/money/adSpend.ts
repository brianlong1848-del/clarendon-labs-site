// ─── Ad spend: per-campaign, per-day rows for the Money "Ads" view ───────────
//
// SERVER ONLY. TikTok Business API (Integrated Report, campaign × day), using
// the same TIKTOK_ACCESS_TOKEN as /analytics and each app's
// <APP>_TIKTOK_ADVERTISER_ID. Rows land in ad_spend (clarendon-studio).
// Meta (src/lib/ads/meta.ts) and Apple Ads (src/lib/money/appleAds.ts, platform
// 'apple', 2026-12-05) write the same row shape.
//
// Installs: TikTok reports SKAdNetwork installs separately from its own
// attributed installs; we take the attributed figure and fall back to SKAN
// when it's zero, so the two are never added together. Same for purchase value.
//
// Deleted campaigns: TikTok's report leaves them out unless asked, so every
// report here filters campaign_status STATUS_ALL. Without it a campaign deleted
// before its days were synced never shows up (Rolligan's July 2026 "App
// promotion", $200, found 2026-12-05).

export type CampaignDay = {
  platform: 'tiktok' | 'meta' | 'apple'
  advertiser_id: string
  campaign_id: string
  campaign_name: string | null
  day: string
  spend_cents: number
  impressions: number
  clicks: number
  installs: number
  conversions: number
  purchase_value_cents: number
  currency: string
}

import { tiktokCall, tiktokToken } from '@/lib/analytics/tiktok'

const METRICS = ['campaign_name', 'spend', 'impressions', 'clicks', 'conversion', 'app_install', 'skan_app_install', 'total_purchase_value', 'skan_total_purchase_value', 'currency']

/** Report filter that keeps deleted campaigns in. */
const ALL_CAMPAIGNS = JSON.stringify([{ field_name: 'campaign_status', filter_type: 'IN', filter_value: JSON.stringify(['STATUS_ALL']) }])

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
const iso = (d: Date) => d.toISOString().slice(0, 10)

/** Splits [start, end] into windows TikTok accepts with a daily breakdown (≤ 30 days). */
function windows(start: string, end: string): [string, string][] {
  const out: [string, string][] = []
  let s = new Date(start + 'T00:00:00Z')
  const e = new Date(end + 'T00:00:00Z')
  while (s <= e) {
    const w = new Date(Math.min(e.getTime(), s.getTime() + 29 * 86400000))
    out.push([iso(s), iso(w)])
    s = new Date(w.getTime() + 86400000)
  }
  return out
}

export async function tiktokCampaignDays(advertiserId: string, start: string, end: string): Promise<CampaignDay[] | { error: string }> {
  if (!tiktokToken()) return { error: 'TIKTOK_ACCESS_TOKEN is not set' }
  const rows: CampaignDay[] = []
  for (const [from, to] of windows(start, end)) {
    for (let page = 1, pages = 1; page <= pages && page <= 20; page++) {
      // Through the shared limiter + 40100 retry in src/lib/analytics/tiktok.ts.
      let data: any
      try {
        data = await tiktokCall('/report/integrated/get/', { query: {
          advertiser_id: advertiserId, report_type: 'BASIC', data_level: 'AUCTION_CAMPAIGN',
          dimensions: JSON.stringify(['campaign_id', 'stat_time_day']), metrics: JSON.stringify(METRICS),
          filtering: ALL_CAMPAIGNS, start_date: from, end_date: to, page: String(page), page_size: '1000',
        } })
      } catch (e) {
        const m = (e as Error).message
        return { error: m.startsWith('TikTok') ? m : `TikTok report failed: ${m}` }
      }
      pages = Number(data?.page_info?.total_page ?? 1)
      for (const r of data?.list ?? []) {
        const m = r.metrics ?? {}
        const spend = n(m.spend), impressions = n(m.impressions)
        if (spend === 0 && impressions === 0) continue
        const installs = n(m.app_install) || n(m.skan_app_install)
        const value = n(m.total_purchase_value) || n(m.skan_total_purchase_value)
        rows.push({
          platform: 'tiktok', advertiser_id: advertiserId,
          campaign_id: String(r.dimensions?.campaign_id ?? ''),
          campaign_name: m.campaign_name ?? null,
          day: String(r.dimensions?.stat_time_day ?? '').slice(0, 10),
          spend_cents: Math.round(spend * 100), impressions, clicks: n(m.clicks),
          installs, conversions: n(m.conversion), purchase_value_cents: Math.round(value * 100),
          currency: m.currency ?? 'USD',
        })
      }
    }
  }
  return rows
}

/** The account's lifetime spend as TikTok reports it (cents, deleted campaigns included). */
export async function tiktokLifetimeCents(advertiserId: string): Promise<number> {
  const data: any = await tiktokCall('/report/integrated/get/', { query: {
    advertiser_id: advertiserId, report_type: 'BASIC', data_level: 'AUCTION_ADVERTISER',
    dimensions: JSON.stringify(['advertiser_id']), metrics: JSON.stringify(['spend']), query_lifetime: 'true',
  } })
  return Math.round((data?.list ?? []).reduce((t: number, r: any) => t + n(r.metrics?.spend), 0) * 100)
}

/** Every campaign's own lifetime total on one account (deleted ones included). A campaign that never delivered has no entry, or a zero one. Throws when TikTok doesn't answer in full. */
export async function tiktokLifetimeByCampaign(advertiserId: string): Promise<Record<string, { spend_cents: number; impressions: number; clicks: number }>> {
  const out: Record<string, { spend_cents: number; impressions: number; clicks: number }> = {}
  for (let page = 1, pages = 1; page <= pages; page++) {
    if (page > 20) throw new Error('TikTok lifetime report has too many pages to read in full')
    const data: any = await tiktokCall('/report/integrated/get/', { query: {
      advertiser_id: advertiserId, report_type: 'BASIC', data_level: 'AUCTION_CAMPAIGN', dimensions: JSON.stringify(['campaign_id']),
      metrics: JSON.stringify(['spend', 'impressions', 'clicks']), query_lifetime: 'true', filtering: ALL_CAMPAIGNS, page: String(page), page_size: '1000',
    } })
    // "Not in the list" is read as "never delivered", so an answer without a list is a failure, not an empty account.
    if (!Array.isArray(data?.list)) throw new Error('TikTok lifetime report came back without a list')
    pages = Number(data?.page_info?.total_page ?? 1)
    for (const r of data.list) out[String(r.dimensions?.campaign_id ?? '')] = { spend_cents: Math.round(n(r.metrics?.spend) * 100), impressions: n(r.metrics?.impressions), clicks: n(r.metrics?.clicks) }
  }
  return out
}

/** The ad account's reporting time zone (mostly fixed offsets, "Etc/GMT+6"). */
export async function tiktokTimeZone(advertiserId: string): Promise<string | undefined> {
  const data: any = await tiktokCall('/advertiser/info/', { query: { advertiser_ids: JSON.stringify([advertiserId]), fields: JSON.stringify(['advertiser_id', 'timezone']) } })
  return data?.list?.[0]?.timezone || undefined
}

/** The day each ad account was opened (ISO), the earliest it can have spent. */
export async function tiktokAccountStarts(advertiserIds: string[]): Promise<Record<string, string>> {
  if (!advertiserIds.length) return {}
  const data: any = await tiktokCall('/advertiser/info/', { query: { advertiser_ids: JSON.stringify(advertiserIds), fields: JSON.stringify(['advertiser_id', 'create_time']) } })
  const out: Record<string, string> = {}
  // One day early: create_time is UTC, report days are in the account's time zone.
  for (const a of data?.list ?? []) if (a.create_time) out[String(a.advertiser_id)] = iso(new Date(Number(a.create_time) * 1000 - 86400000))
  return out
}
