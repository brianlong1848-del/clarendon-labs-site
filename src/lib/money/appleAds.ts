// ─── Apple Ads (App Store search ads) → ad_spend rows ───────────────────────
//
// SERVER ONLY (2026-12-05). Campaign × day spend from the Apple Ads Campaign
// Management API v5, written to ad_spend as platform 'apple' next to TikTok and
// Meta, so Money → Ads, the P&L and the Studio app count it with no other change.
//
// Auth is Apple's OAuth client-credentials flow: an API user in Apple Ads
// (Account Settings → User Management → invite an "API Account Read Only" user,
// then that user's Settings → API → upload the public key) gives the client id,
// team id and key id. The client secret is an ES256 JWT we sign with the
// matching private key; it's swapped for a one-hour access token.
//
//   APPLE_ADS_CLIENT_ID    SEARCHADS.xxxxxxxx…
//   APPLE_ADS_TEAM_ID      SEARCHADS.xxxxxxxx…
//   APPLE_ADS_KEY_ID       the key id Apple shows after the public key upload
//   APPLE_ADS_PRIVATE_KEY  PEM (EC P-256), \n-escaped is fine
//   APPLE_ADS_ORG_ID       optional; otherwise every org the API user can read
//
// Spend comes in the org's currency (localSpend); anything not USD is converted
// at the day's rate (src/lib/money/fx.ts). Days are in the org's time zone,
// like the Apple Ads dashboard. Installs are Apple's own (tap + view-through),
// which need no SDK. purchase_value_cents stays 0: Apple Ads doesn't report it.

import { createSign } from 'node:crypto'
import { analyticsRegistry } from '@/lib/analytics/registry'
import { toUsd } from '@/lib/money/fx'
import type { CampaignDay } from '@/lib/money/adSpend'

const API = 'https://api.searchads.apple.com/api/v5'

export type AppleCampaignDay = Omit<CampaignDay, 'platform'> & { platform: 'apple'; app_slug: string | null }

export function appleAdsConfigured() {
  return !!(process.env.APPLE_ADS_CLIENT_ID && process.env.APPLE_ADS_TEAM_ID && process.env.APPLE_ADS_KEY_ID && process.env.APPLE_ADS_PRIVATE_KEY)
}

function clientSecret(): string {
  const now = Math.floor(Date.now() / 1000)
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const input = `${b64({ alg: 'ES256', kid: process.env.APPLE_ADS_KEY_ID })}.${b64({
    sub: process.env.APPLE_ADS_CLIENT_ID, iss: process.env.APPLE_ADS_TEAM_ID,
    aud: 'https://appleid.apple.com', iat: now, exp: now + 3600,
  })}`
  const sign = createSign('SHA256')
  sign.update(input)
  sign.end()
  const sig = sign.sign({ key: process.env.APPLE_ADS_PRIVATE_KEY!.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363' })
  return `${input}.${sig.toString('base64url')}`
}

let tokenCache: { token: string; until: number } | null = null
async function accessToken(): Promise<string> {
  if (tokenCache && tokenCache.until > Date.now() + 60_000) return tokenCache.token
  const body = new URLSearchParams({
    grant_type: 'client_credentials', client_id: process.env.APPLE_ADS_CLIENT_ID!,
    client_secret: clientSecret(), scope: 'searchadsorg',
  })
  const res = await fetch('https://appleid.apple.com/auth/oauth2/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, cache: 'no-store',
  })
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string }
  if (!res.ok || !j.access_token) throw new Error(`Apple Ads sign-in failed: ${j.error ?? `HTTP ${res.status}`}`)
  tokenCache = { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 }
  return j.access_token
}

async function call<T>(path: string, init: { method?: string; body?: unknown; orgId?: string } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? 'GET', cache: 'no-store',
    headers: {
      Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json',
      ...(init.orgId ? { 'X-AP-Context': `orgId=${init.orgId}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  const j = (await res.json().catch(() => null)) as { data?: unknown; error?: { errors?: { message?: string }[] } } | null
  if (!res.ok) throw new Error(`Apple Ads ${path.split('?')[0]}: HTTP ${res.status} ${j?.error?.errors?.[0]?.message ?? ''}`.trim())
  return j?.data as T
}

async function orgIds(): Promise<string[]> {
  const fixed = process.env.APPLE_ADS_ORG_ID?.trim()
  if (fixed) return fixed.split(',').map((s) => s.trim()).filter(Boolean)
  const acls = await call<{ orgId: number | string }[]>('/acls')
  return (acls ?? []).map((a) => String(a.orgId))
}

const iso = (d: Date) => d.toISOString().slice(0, 10)
/** DAILY reports accept at most 90 days per request. */
function windows(start: string, end: string): [string, string][] {
  const out: [string, string][] = []
  let s = new Date(`${start}T00:00:00Z`)
  const e = new Date(`${end}T00:00:00Z`)
  while (s <= e) {
    const w = new Date(Math.min(e.getTime(), s.getTime() + 89 * 86400000))
    out.push([iso(s), iso(w)])
    s = new Date(w.getTime() + 86400000)
  }
  return out
}
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }

type Row = {
  metadata?: { campaignId?: number | string; campaignName?: string; adamId?: number | string; app?: { adamId?: number | string } }
  granularity?: {
    date?: string; impressions?: number; taps?: number
    totalInstalls?: number; tapInstalls?: number; viewInstalls?: number; installs?: number
    localSpend?: { amount?: string | number; currency?: string }
  }[]
}

/** `includeDeleted` asks for deleted campaigns too (the lifetime reconciliation):
 *  without it a campaign deleted before its days were synced would be missed. */
export async function appleCampaignDays(start: string, end: string, opts: { includeDeleted?: boolean } = {}): Promise<AppleCampaignDay[] | { error: string }> {
  if (!appleAdsConfigured()) return { error: 'Apple Ads API not connected (APPLE_ADS_* env vars)' }
  const slugByAdam = new Map(analyticsRegistry().map((a) => [a.appStoreId, a.id]))
  const out: AppleCampaignDay[] = []
  try {
    for (const org of await orgIds()) {
      for (const [from, to] of windows(start, end)) {
        for (let offset = 0, page = 0; page < 20; page++) {
          const data = await call<{ reportingDataResponse?: { row?: Row[] }; pagination?: { totalResults?: number; itemsPerPage?: number } }>(
            '/reports/campaigns', { method: 'POST', orgId: org, body: {
              startTime: from, endTime: to, granularity: 'DAILY', timeZone: 'ORTZ',
              selector: {
                orderBy: [{ field: 'campaignId', sortOrder: 'ASCENDING' }], pagination: { offset, limit: 1000 },
                ...(opts.includeDeleted ? { conditions: [{ field: 'deleted', operator: 'IN', values: ['true', 'false'] }] } : {}),
              },
              returnRecordsWithNoMetrics: false, returnRowTotals: false, returnGrandTotals: false,
            } })
          const rows = data?.reportingDataResponse?.row ?? []
          for (const r of rows) {
            const m = r.metadata ?? {}
            const adam = String(m.adamId ?? m.app?.adamId ?? '')
            for (const g of r.granularity ?? []) {
              const spend = n(g.localSpend?.amount), impressions = n(g.impressions)
              if (spend === 0 && impressions === 0) continue
              const day = String(g.date ?? '').slice(0, 10)
              const cur = (g.localSpend?.currency ?? 'USD').toUpperCase()
              let usd = spend
              if (cur !== 'USD') {
                const c = await toUsd(spend, cur, day)
                if (!c) return { error: `Apple Ads: no ${cur}→USD rate for ${day}` }
                usd = c.usd
              }
              out.push({
                platform: 'apple', advertiser_id: org, app_slug: slugByAdam.get(adam) ?? null,
                campaign_id: String(m.campaignId ?? ''), campaign_name: m.campaignName ?? null, day,
                spend_cents: Math.round(usd * 100), impressions, clicks: n(g.taps),
                installs: n(g.totalInstalls) || n(g.tapInstalls) + n(g.viewInstalls) || n(g.installs),
                conversions: 0, purchase_value_cents: 0, currency: 'USD',
              })
            }
          }
          const total = n(data?.pagination?.totalResults)
          offset += rows.length
          if (!rows.length || offset >= total) break
        }
      }
    }
  } catch (e) {
    return { error: (e as Error).message }
  }
  return out
}

// For the region sync (src/lib/ads/regions.ts), which runs its own grouped reports.
export { call as appleAdsCall, orgIds as appleAdsOrgIds }
