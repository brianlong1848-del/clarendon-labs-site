// ─── Ad results by country and region → ad_spend_region ─────────────────────
//
// SERVER ONLY (2026-12-05, FEAT-CLA-041 follow-up). Day × campaign × country ×
// region rows from each ad platform's own report. Nothing is collected from
// app users: these are the platforms' delivery reports.
//
//   TikTok — Audience report (/report/integrated/get/, report_type AUDIENCE),
//            dimensions [campaign_id, country_code, stat_time_day] and
//            [campaign_id, province_id, stat_time_day]. TikTok allows one
//            audience dimension per request, so a province's country comes from
//            /tool/region/ (location id → name + country). Province ids that
//            lookup doesn't list (and -1, "unknown") stay in the country row only.
//   Meta   — Insights, level=campaign, time_increment=1, breakdowns=country and
//            breakdowns=country,region. Meta does not return installs (an
//            off-Meta action) with the region breakdown, so Meta region rows
//            carry spend, impressions and clicks; installs are on the country row.
//   Apple  — /reports/campaigns grouped by countryOrRegion (daily; Apple
//            serves daily rows for the last 90 days only) and by
//            [countryCode, adminArea]. Apple folds areas under 100 impressions
//            into "other", which at daily grain swallows every area of a small
//            campaign, so areas are pulled as one total per calendar month and
//            stored on the month's first day. "other" is skipped (it is still
//            inside the country row).
//
// Every platform writes a whole-country row (region_code '') per day, which is
// what the country screen's "Ad results" tile adds up, plus its region rows.
// Each function returns rows or { error }, never throws. Jinglewire
// (kid-directed) keeps spend only.

import { tiktokCall, tiktokCached, tiktokToken } from '@/lib/analytics/tiktok'
import { appleAdsCall, appleAdsConfigured, appleAdsOrgIds } from '@/lib/money/appleAds'
import { toUsd } from '@/lib/money/fx'
import { KID_APPS, adAccountId, metaConfigured, metaGet } from './meta'
import { regionSlug } from './regionMatch'

export type RegionDay = {
  platform: 'tiktok' | 'meta' | 'apple'
  campaign_id: string
  app_slug: string | null
  day: string
  /** ISO-3166 alpha-2, upper case; 'ZZ' when the platform gave none. */
  country: string
  /** '' = the whole-country row. */
  region_code: string
  region_name: string | null
  spend_cents: number
  impressions: number
  clicks: number
  installs: number
}
export type RegionPull = { rows: RegionDay[]; notes: string[] } | { error: string }

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
const iso = (d: Date) => d.toISOString().slice(0, 10)
const cc = (v: unknown) => { const s = String(v ?? '').toUpperCase(); return /^[A-Z]{2}$/.test(s) ? s : 'ZZ' }

function windows(start: string, end: string, days: number): [string, string][] {
  const out: [string, string][] = []
  let s = new Date(`${start}T00:00:00Z`)
  const e = new Date(`${end}T00:00:00Z`)
  while (s <= e && out.length < 60) {
    const w = new Date(Math.min(e.getTime(), s.getTime() + (days - 1) * 86400000))
    out.push([iso(s), iso(w)])
    s = new Date(w.getTime() + 86400000)
  }
  return out
}

/** Sums rows that share a key, so one upsert never touches a row twice. */
export function mergeRegionDays(rows: RegionDay[]): RegionDay[] {
  const by = new Map<string, RegionDay>()
  for (const r of rows) {
    const k = [r.platform, r.day, r.campaign_id, r.country, r.region_code].join('|')
    const hit = by.get(k)
    if (!hit) { by.set(k, { ...r }); continue }
    hit.spend_cents += r.spend_cents; hit.impressions += r.impressions; hit.clicks += r.clicks; hit.installs += r.installs
  }
  return Array.from(by.values())
}

// ── TikTok ───────────────────────────────────────────────────────────────────

type TikTokPlace = { name: string; country: string }
/** TikTok location id → province name + country, from /tool/region/. */
async function tiktokProvinces(advertiserId: string): Promise<Map<string, TikTokPlace>> {
  return tiktokCached(`provinces:${advertiserId}`, false, async () => {
    const data = await tiktokCall('/tool/region/', { query: {
      advertiser_id: advertiserId, placements: JSON.stringify(['PLACEMENT_TIKTOK']), objective_type: 'APP_PROMOTION', level_range: 'TO_PROVINCE',
    } })
    const out = new Map<string, TikTokPlace>()
    for (const r of (data?.region_info ?? []) as { level?: string; location_id?: string; name?: string; region_code?: string }[]) {
      if (r.level === 'PROVINCE' && r.location_id && r.name) out.set(String(r.location_id), { name: r.name, country: cc(r.region_code) })
    }
    return out
  }, 6 * 60 * 60_000)
}

export async function tiktokRegionDays(app: string, advertiserId: string, start: string, end: string): Promise<RegionPull> {
  if (!tiktokToken()) return { error: 'TIKTOK_ACCESS_TOKEN is not set' }
  const kid = KID_APPS.has(app)
  const rows: RegionDay[] = []
  const notes: string[] = []
  let unmappedCents = 0
  try {
    const places = await tiktokProvinces(advertiserId)
    for (const dim of ['country_code', 'province_id'] as const) {
      for (const [from, to] of windows(start, end, 30)) {
        for (let page = 1, pages = 1; page <= pages && page <= 30; page++) {
          const data = await tiktokCall('/report/integrated/get/', { timeout: 40000, query: {
            advertiser_id: advertiserId, report_type: 'AUDIENCE', data_level: 'AUCTION_CAMPAIGN',
            dimensions: JSON.stringify(['campaign_id', dim, 'stat_time_day']),
            metrics: JSON.stringify(['spend', 'impressions', 'clicks', 'app_install']),
            // Audience reports leave deleted campaigns out unless asked.
            filtering: JSON.stringify([{ field_name: 'campaign_status', filter_type: 'IN', filter_value: '["STATUS_ALL"]' }]),
            start_date: from, end_date: to, page: String(page), page_size: '1000',
          } })
          pages = n(data?.page_info?.total_page) || 1
          for (const r of (data?.list ?? []) as { dimensions?: Record<string, string>; metrics?: Record<string, unknown> }[]) {
            const m = r.metrics ?? {}, d = r.dimensions ?? {}
            const spend_cents = Math.round(n(m.spend) * 100), impressions = n(m.impressions)
            if (!spend_cents && !impressions) continue
            const base = {
              platform: 'tiktok' as const, campaign_id: String(d.campaign_id ?? ''), app_slug: app, day: String(d.stat_time_day ?? '').slice(0, 10),
              spend_cents, impressions, clicks: n(m.clicks), installs: kid ? 0 : n(m.app_install),
            }
            if (dim === 'country_code') rows.push({ ...base, country: cc(d.country_code), region_code: '', region_name: null })
            else {
              const place = places.get(String(d.province_id ?? ''))
              if (!place) { unmappedCents += spend_cents; continue }
              rows.push({ ...base, country: place.country, region_code: regionSlug(place.name), region_name: place.name })
            }
          }
        }
      }
    }
  } catch (e) { return { error: (e as Error).message } }
  if (unmappedCents) notes.push(`$${(unmappedCents / 100).toFixed(2)} had no known province (country row only)`)
  return { rows: mergeRegionDays(rows), notes }
}

// ── Meta ─────────────────────────────────────────────────────────────────────

const INSTALL_ACTIONS = ['mobile_app_install', 'app_install', 'omni_app_install']

/** `appOf` maps a campaign id to its app (the ad-spend sync already knows). */
export async function metaRegionDays(start: string, end: string, appOf: (campaignId: string) => string | null): Promise<RegionPull> {
  if (!metaConfigured()) return { error: 'META_ACCESS_TOKEN is not set' }
  const notes: string[] = []
  const pull = async (breakdowns: string, fields: string) => {
    const out: Record<string, unknown>[] = []
    let after: string | undefined
    for (let page = 0; page < 40; page++) {
      const body = await metaGet(`act_${adAccountId()}/insights`, {
        level: 'campaign', breakdowns, time_increment: '1', limit: '500', fields,
        time_range: JSON.stringify({ since: start, until: end }),
        ...(after ? { after } : {}),
      }) as { data?: Record<string, unknown>[]; paging?: { cursors?: { after?: string }; next?: string } }
      out.push(...(body.data ?? []))
      after = body.paging?.next ? body.paging.cursors?.after : undefined
      if (!after) break
    }
    return out
  }
  const base = (r: Record<string, unknown>) => {
    const campaign_id = String(r.campaign_id ?? '')
    return {
      platform: 'meta' as const, campaign_id, app_slug: appOf(campaign_id), day: String(r.date_start ?? '').slice(0, 10),
      spend_cents: Math.round(n(r.spend) * 100), impressions: n(r.impressions), clicks: n(r.clicks),
    }
  }
  const rows: RegionDay[] = []
  try {
    const countries = await pull('country', 'campaign_id,spend,impressions,clicks,actions')
    // Where each campaign delivered, for the fallback below.
    const delivered = new Map<string, Set<string>>()
    for (const r of countries) {
      const b = base(r)
      if (!b.spend_cents && !b.impressions) continue
      const kid = !!b.app_slug && KID_APPS.has(b.app_slug)
      const actions = (r.actions as { action_type?: string; value?: unknown }[] | undefined) ?? []
      const installs = kid ? 0 : actions.filter((a) => INSTALL_ACTIONS.includes(a.action_type ?? '')).reduce((t, a) => t + n(a.value), 0)
      const country = cc(r.country)
      delivered.set(b.campaign_id, (delivered.get(b.campaign_id) ?? new Set()).add(country))
      rows.push({ ...b, country, region_code: '', region_name: null, installs })
    }
    // Region rows. Meta's docs list `country` and `region` as separate
    // breakdowns; the pair is asked for first because it names the country
    // outright. If Meta refuses it, `region` alone is used and the country is
    // taken from the campaign when it delivered to exactly one.
    let regions: Record<string, unknown>[]
    let paired = true
    try { regions = await pull('country,region', 'campaign_id,spend,impressions,clicks') }
    catch (e) {
      paired = false
      notes.push(`country,region breakdown refused (${(e as Error).message.slice(0, 120)}); used region alone`)
      regions = await pull('region', 'campaign_id,spend,impressions,clicks')
    }
    for (const r of regions) {
      const b = base(r)
      const name = String(r.region ?? '').trim()
      if ((!b.spend_cents && !b.impressions) || !name || /^unknown$/i.test(name)) continue
      const only = delivered.get(b.campaign_id)
      const country = paired ? cc(r.country) : only?.size === 1 ? Array.from(only)[0] : 'ZZ'
      rows.push({ ...b, country, region_code: regionSlug(name), region_name: name, installs: 0 })
    }
  } catch (e) { return { error: `Meta report failed: ${(e as Error).message}` } }
  return { rows: mergeRegionDays(rows), notes }
}

// ── Apple Ads ────────────────────────────────────────────────────────────────

type AppleRow = {
  other?: boolean
  metadata?: Record<string, unknown>
  granularity?: AppleCell[]
  total?: AppleCell
}
type AppleCell = { date?: string; impressions?: number; taps?: number; totalInstalls?: number; tapInstalls?: number; viewInstalls?: number; installs?: number; localSpend?: { amount?: string | number; currency?: string } }

/** Calendar months overlapping [start, end], each clipped to the range's end. */
function months(start: string, end: string): [string, string][] {
  const out: [string, string][] = []
  let y = Number(start.slice(0, 4)), m = Number(start.slice(5, 7))
  while (out.length < 36) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`
    if (first > end) break
    const last = iso(new Date(Date.UTC(y, m, 0)))
    out.push([first, last < end ? last : end])
    if (++m > 12) { m = 1; y++ }
  }
  return out
}

export async function appleRegionDays(start: string, end: string, appOf: (campaignId: string) => string | null): Promise<RegionPull> {
  if (!appleAdsConfigured()) return { error: 'Apple Ads API not connected (APPLE_ADS_* env vars)' }
  const notes: string[] = []
  // Daily rows only reach 90 days back.
  const floor = iso(new Date(Date.now() - 89 * 86400000))
  const asked = start
  if (start < floor) { notes.push(`Apple serves daily rows for 90 days only: country rows start at ${floor}`); start = floor }
  const rows: RegionDay[] = []
  const report = async (org: string, from: string, to: string, groupBy: string[], daily = true) => {
    const out: AppleRow[] = []
    for (let offset = 0, page = 0; page < 30; page++) {
      const data = await appleAdsCall<{ reportingDataResponse?: { row?: AppleRow[] }; pagination?: { totalResults?: number } }>(
        '/reports/campaigns', { method: 'POST', orgId: org, body: {
          startTime: from, endTime: to, timeZone: 'ORTZ', groupBy, ...(daily ? { granularity: 'DAILY' } : {}),
          selector: { orderBy: [{ field: 'campaignId', sortOrder: 'ASCENDING' }], pagination: { offset, limit: 1000 } },
          // Without a granularity Apple requires row totals (one cell per row).
          returnRecordsWithNoMetrics: false, returnRowTotals: !daily, returnGrandTotals: false,
        } })
      const got = data?.reportingDataResponse?.row ?? []
      out.push(...got)
      offset += got.length
      if (!got.length || offset >= n(data?.pagination?.totalResults)) break
    }
    return out
  }
  const add = async (r: AppleRow, place: (m: Record<string, unknown>) => { country: string; region_code: string; region_name: string | null } | null, monthStart?: string) => {
    const m = r.metadata ?? {}
    const where = place(m)
    if (!where) return
    const campaign_id = String(m.campaignId ?? '')
    const app = appOf(campaign_id)
    for (const g of monthStart ? (r.total ? [r.total] : []) : r.granularity ?? []) {
      const spend = n(g.localSpend?.amount), impressions = n(g.impressions)
      if (!spend && !impressions) continue
      const day = monthStart ?? String(g.date ?? '').slice(0, 10)
      const cur = (g.localSpend?.currency ?? 'USD').toUpperCase()
      let usd = spend
      if (cur !== 'USD' && spend) {
        const c = await toUsd(spend, cur, day)
        if (!c) throw new Error(`no ${cur}→USD rate for ${day}`)
        usd = c.usd
      }
      rows.push({
        platform: 'apple', campaign_id, app_slug: app, day, ...where,
        spend_cents: Math.round(usd * 100), impressions, clicks: n(g.taps),
        installs: app && KID_APPS.has(app) ? 0 : n(g.totalInstalls) || n(g.tapInstalls) + n(g.viewInstalls) || n(g.installs),
      })
    }
  }
  try {
    for (const org of await appleAdsOrgIds()) {
      for (const [from, to] of windows(start, end, 90)) {
        for (const r of await report(org, from, to, ['countryOrRegion'])) {
          await add(r, (m) => ({ country: cc(m.countryOrRegion ?? m.countryCode), region_code: '', region_name: null }))
        }
      }
      // Areas: one total per calendar month (see the header). The docs list
      // adminArea as a groupBy value without showing its row format; Apple
      // refuses it with countryOrRegion and takes it with countryCode.
      let other = 0, named = 0
      for (const [from, to] of months(asked, end)) {
        let areas: AppleRow[]
        try { areas = await report(org, from, to, ['countryCode', 'adminArea'], false) }
        catch (e) { notes.push(`adminArea report refused for ${from}: ${(e as Error).message.slice(0, 160)}`); continue }
        for (const r of areas) {
          const m = r.metadata ?? {}
          const raw = String(m.adminArea ?? '').trim()
          if (r.other || !raw || /^other$/i.test(raw)) { other++; continue }
          if (!named++) notes.push(`sample area: adminArea=${JSON.stringify(m.adminArea)} countryCode=${JSON.stringify(m.countryCode)} countryOrRegion=${JSON.stringify(m.countryOrRegion)}`)
          // Seen as "US|CA" in Apple's targeting API; a bare name is handled too.
          const parts = raw.split('|')
          const name = parts[parts.length - 1].trim()
          const country = cc(parts.length > 1 ? parts[0] : m.countryCode ?? m.countryOrRegion)
          if (name) await add(r, () => ({ country, region_code: regionSlug(name), region_name: name }), from)
        }
      }
      notes.push(`areas: ${named} named, ${other} folded into "other" (under 100 impressions)`)
    }
  } catch (e) { return { error: `Apple Ads: ${(e as Error).message}` } }
  return { rows: mergeRegionDays(rows), notes }
}
