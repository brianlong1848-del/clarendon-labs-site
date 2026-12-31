// ─── Meta ads: promote a post, read results, sync spend ──────────────────────
//
// SERVER ONLY. Uses the same META_ACCESS_TOKEN (Analytics API system user) as
// publishing, against ONE shared ad account for the whole studio
// ("Clarendon Labs", act_1468518541834459 — Meta caps the unverified business
// at one ad account). Each app gets its own campaigns, named "<App> · …", so
// spend still splits per app in Money → Ads.
//
// A promotion = campaign → ad set (budget, dates, audience) → ad whose
// creative is the EXISTING Facebook or Instagram post, so likes and comments
// stay on the original post.
//
// What the token needs (Business settings → System users → Analytics API):
//   • the ad account assigned with "Manage campaigns"
//   • the app's Page + Instagram account assigned (already true for publishing)
//   • ads_management + ads_read scopes on the token (regenerate if missing)
// adsStatus() checks all three and says which one is missing.
//
// Guardrails: 18+ only on every app (Gag Order is 17+, Jinglewire markets to
// parents only), a per-day and per-promotion spend cap (env, defaults below),
// and no tracking of any kind for Jinglewire — spend only, never installs.

import { pageFor, igFor, grantedPermissions, PUBLISH_APPS } from '@/lib/publish/platforms'
import { rest } from '@/lib/publish/store'
import type { AudiencePreset } from './presets'
import { STORE_APPS, downloadLink, learnMoreLink } from './store'
import { metaSetStatus } from './control'
import { metaInstalls } from './metaInstalls'
import { metaPurchaseValue } from './metaPurchases'

const G = 'https://graph.facebook.com/v22.0'  // v22+: Instagram ads use instagram_user_id
const token = () => process.env.META_ACCESS_TOKEN
export const adAccountId = () => (process.env.META_AD_ACCOUNT_ID || '1468518541834459').replace(/^act_/, '')
const act = () => `act_${adAccountId()}`

export const LIMITS = {
  maxDailyCents: Math.round(Number(process.env.META_MAX_DAILY_USD || 50) * 100),
  maxTotalCents: Math.round(Number(process.env.META_MAX_TOTAL_USD || 500) * 100),
  minDailyCents: 100,
  minAge: 18,
}
/** Kid-directed: ads must target parents, and nothing is ever attributed. */
export const KID_APPS = new Set(['jinglewire'])

async function call(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(25000), ...init })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || body?.error) {
    const e = body?.error
    throw new Error(e?.error_user_msg || e?.error_user_title || e?.message || `HTTP ${res.status}`)
  }
  return body
}
export const metaPost = (path: string, params: Record<string, unknown>) => post(path, params)
const post = (path: string, params: Record<string, unknown>) => {
  const form = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) form.set(k, typeof v === 'string' ? v : JSON.stringify(v))
  form.set('access_token', token() ?? '')
  return call(`${G}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() })
}
const get = (path: string, params: Record<string, string> = {}) =>
  call(`${G}/${path}?${new URLSearchParams({ ...params, access_token: token() ?? '' })}`)
/** One Graph API GET (server only) — for the ad-media resolver in ./media.ts. */
export const metaGet = get
export const metaConfigured = () => !!token()

const STATUS_WORD: Record<string, string> = { ACTIVE: 'running', PAUSED: 'paused', PENDING_REVIEW: 'in_review', DISAPPROVED: 'rejected', PREAPPROVED: 'in_review',
  PENDING_BILLING_INFO: 'no_funds', CAMPAIGN_PAUSED: 'paused', ADSET_PAUSED: 'paused', ARCHIVED: 'ended', DELETED: 'ended', WITH_ISSUES: 'running', IN_PROCESS: 'in_review' }
/** Meta's effective_status → the one-word status the Campaigns card colours. */
export const metaStatusWord = (effective?: string) => (effective && STATUS_WORD[effective]) || 'unknown'

export type MetaAdCreative = {
  thumbnail_url?: string; video_id?: string; effective_instagram_media_id?: string; effective_object_story_id?: string; instagram_permalink_url?: string; object_type?: string
}
export type MetaCampaignAd = { ad_id: string; name: string; effective_status?: string; creative?: MetaAdCreative }

/** The ad sets of one campaign: end time and status, to tell a campaign that
 *  ran out its schedule (Meta keeps it ACTIVE) from one still running. */
export async function metaCampaignAdSets(campaignId: string): Promise<{ adset_id: string; end_time?: string; status?: string }[]> {
  if (!token()) return []
  const body = await get(`${campaignId}/adsets`, { fields: 'id,end_time,effective_status', limit: '50' })
  return (body.data ?? []).map((a: any) => ({ adset_id: String(a.id), end_time: a.end_time, status: a.effective_status }))
}

/** The ads of one campaign with their creatives (which post / video each one
 *  shows). Creatives don't change, so callers cache this for an hour. */
export async function metaCampaignAds(campaignId: string): Promise<MetaCampaignAd[]> {
  if (!token()) return []
  const body = await get(`${campaignId}/ads`, { fields: 'id,name,effective_status,creative{thumbnail_url,video_id,effective_instagram_media_id,effective_object_story_id,instagram_permalink_url,object_type}', thumbnail_width: '1080', thumbnail_height: '1080', limit: '50' })
  return (body.data ?? []).map((a: any) => ({ ad_id: String(a.id), name: a.name ?? String(a.id), effective_status: a.effective_status, creative: a.creative }))
}

export type MetaAdStats = { ad_id: string; name?: string; spend_cents: number; impressions?: number; clicks?: number; ctr?: number; cpc_cents?: number; views15s?: number }
/** Ad-level figures for one campaign over [start, end]. */
export async function metaAdInsights(campaignId: string, start: string, end: string): Promise<MetaAdStats[]> {
  if (!token()) return []
  const body = await get(`${campaignId}/insights`, { level: 'ad', fields: 'ad_id,ad_name,spend,impressions,clicks,ctr,cpc,video_15_sec_watched_actions', time_range: JSON.stringify({ since: start, until: end }), limit: '100' })
  return (body.data ?? []).map((r: any) => ({
    ad_id: String(r.ad_id), name: r.ad_name, spend_cents: Math.round(Number(r.spend ?? 0) * 100),
    impressions: r.impressions != null ? Number(r.impressions) : undefined, clicks: r.clicks != null ? Number(r.clicks) : undefined,
    ctr: r.ctr != null ? Number(r.ctr) : undefined, cpc_cents: r.cpc != null ? Math.round(Number(r.cpc) * 100) : undefined,
    views15s: r.video_15_sec_watched_actions ? (r.video_15_sec_watched_actions as any[]).filter((a) => a.action_type === 'video_view').reduce((s, a) => s + Number(a.value ?? 0), 0) : undefined,
  }))
}

// ── Readiness ────────────────────────────────────────────────────────────────

const ACCOUNT_STATUS: Record<number, string> = {
  1: 'active', 2: 'disabled', 3: 'unsettled (a payment failed)', 7: 'pending risk review', 8: 'pending settlement',
  9: 'in grace period', 100: 'pending closure', 101: 'closed',
}

export type AdsStatus = {
  ready: boolean
  reasons: string[]
  account?: { id: string; name: string; status: string; currency: string; timezone: string; amount_spent_cents: number }
  limits: typeof LIMITS
}

export async function adsStatus(): Promise<AdsStatus> {
  const reasons: string[] = []
  if (!token()) return { ready: false, reasons: ['META_ACCESS_TOKEN isn’t set on this deployment.'], limits: LIMITS }
  const perms = await grantedPermissions()
  // Empty = Meta didn't say (some system-user tokens); let the account call decide.
  if (perms.size > 0) for (const p of ['ads_management', 'ads_read']) {
    if (!perms.has(p)) reasons.push(`The Meta token is missing ${p}. Business settings → System users → Analytics API → Generate token, tick ads_management + ads_read (keep the existing ticks), and save it as META_ACCESS_TOKEN in Vercel.`)
  }
  let account: AdsStatus['account']
  try {
    const a = await get(act(), { fields: 'name,account_status,disable_reason,currency,timezone_name,amount_spent' })
    account = {
      id: adAccountId(), name: a.name, status: ACCOUNT_STATUS[a.account_status] ?? `status ${a.account_status}`,
      currency: a.currency, timezone: a.timezone_name, amount_spent_cents: Number(a.amount_spent ?? 0),
    }
    if (a.account_status !== 1) reasons.push(`The ad account is ${account.status}. Open Billing & payments in Meta to fix it.`)
  } catch (e) {
    const msg = (e as Error).message
    reasons.push(/permission|does not exist|not authorized|access/i.test(msg)
      ? 'The portal can’t reach the “Clarendon Labs” ad account. Business settings → Ad accounts → Clarendon Labs → Assign people → Analytics API → turn on “Manage campaigns”.'
      : `Meta: ${msg}`)
  }
  return { ready: reasons.length === 0, reasons, account, limits: LIMITS }
}

// ── Audience ─────────────────────────────────────────────────────────────────

export type Place = { key: string; name: string; type: 'country' | 'region' | 'city'; country?: string; region?: string; radiusMiles?: number }
export type Interest = { id: string; name: string; audience?: number }
export type Audience = {
  ageMin: number
  ageMax: number
  genders: 'all' | 'men' | 'women'
  places: Place[]
  interests: Interest[]
  /** Let Meta reach beyond the interests when it predicts better results. */
  expand: boolean
  /** Meta language ids — only people who use Facebook/Instagram in these
   *  languages (a market edition's language; see publish/markets.ts). */
  locales?: number[]
}
export const DEFAULT_AUDIENCE: Audience = { ageMin: 18, ageMax: 65, genders: 'all', places: [{ key: 'US', name: 'United States', type: 'country' }], interests: [], expand: false }

export async function searchPlaces(q: string): Promise<Place[]> {
  const body = await get('search', { type: 'adgeolocation', q, location_types: JSON.stringify(['country', 'region', 'city']), limit: '12' })
  return (body.data ?? []).map((r: any) => ({
    key: String(r.key), name: r.name, type: r.type, country: r.country_name ?? r.country_code, region: r.region,
  }))
}

export async function searchInterests(q: string): Promise<Interest[]> {
  const body = await get('search', { type: 'adinterest', q, limit: '15' })
  return (body.data ?? []).map((r: any) => ({ id: String(r.id), name: r.name, audience: Number(r.audience_size_upper_bound ?? r.audience_size ?? 0) || undefined }))
}

const EU = new Set(['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE'])

export function checkAudience(appId: string, a: Audience): string[] {
  const out: string[] = []
  if (a.ageMin < LIMITS.minAge) out.push(`Ads from the studio target ${LIMITS.minAge}+ only.`)
  if (a.ageMax < a.ageMin || a.ageMax > 65) out.push('Age range must be between the minimum and 65+.')
  if (!a.places.length) out.push('Pick at least one place.')
  if (KID_APPS.has(appId) && a.ageMin < 25) out.push('Jinglewire ads go to parents only — set the minimum age to 25 or older.')
  return out
}

function targetingSpec(a: Audience, platform: 'facebook' | 'instagram') {
  const geo: Record<string, unknown> = {}
  const countries = a.places.filter((p) => p.type === 'country').map((p) => p.key)
  const regions = a.places.filter((p) => p.type === 'region').map((p) => ({ key: p.key }))
  const cities = a.places.filter((p) => p.type === 'city').map((p) => ({ key: p.key, radius: p.radiusMiles ?? 15, distance_unit: 'mile' }))
  if (countries.length) geo.countries = countries
  if (regions.length) geo.regions = regions
  if (cities.length) geo.cities = cities
  return {
    geo_locations: geo,
    // With Advantage+ audience ("expand") Meta only accepts the minimum age as a
    // hard limit (up to 25); the maximum must stay 65 and works as a suggestion.
    age_min: a.expand ? Math.min(a.ageMin, 25) : a.ageMin,
    age_max: a.expand ? 65 : a.ageMax,
    ...(a.genders === 'men' ? { genders: [1] } : a.genders === 'women' ? { genders: [2] } : {}),
    ...(a.locales?.length ? { locales: a.locales } : {}),
    ...(a.interests.length ? { flexible_spec: [{ interests: a.interests.map((i) => ({ id: i.id, name: i.name })) }] } : {}),
    publisher_platforms: [platform],
    ...(platform === 'facebook' ? { facebook_positions: ['feed', 'facebook_reels'] } : { instagram_positions: ['stream', 'reels', 'story'] }),
    targeting_automation: { advantage_audience: a.expand ? 1 : 0 },
  }
}

/** Monthly people Meta could reach with this audience — a range, as Meta gives it. */
export async function estimateReach(a: Audience, platform: 'facebook' | 'instagram'): Promise<{ low: number; high: number } | null> {
  try {
    const body = await get(`${act()}/delivery_estimate`, { targeting_spec: JSON.stringify(targetingSpec(a, platform)), optimization_goal: 'REACH' })
    const d = body.data?.[0]
    if (!d) return null
    return { low: Number(d.estimate_mau_lower_bound ?? 0), high: Number(d.estimate_mau_upper_bound ?? 0) }
  } catch { return null }
}

// ── Promotions ───────────────────────────────────────────────────────────────

export type Goal = 'engagement' | 'reach' | 'downloads' | 'learn_more'
export const GOALS: Record<Goal, { label: string; objective: string; optimization: string; destination?: string }> = {
  // Traffic to the App Store with a "Download" button on the ad. (True
  // install-optimised campaigns need each app registered as a Meta app with
  // SKAdNetwork; this works today and still sends people straight to install.)
  downloads: { label: 'App downloads — “Download” button to the App Store', objective: 'OUTCOME_TRAFFIC', optimization: 'LINK_CLICKS', destination: 'WEBSITE' },
  learn_more: { label: 'Website visits — “Learn more” button to the app’s site', objective: 'OUTCOME_TRAFFIC', optimization: 'LINK_CLICKS', destination: 'WEBSITE' },
  engagement: { label: 'More engagement (likes, comments, shares)', objective: 'OUTCOME_ENGAGEMENT', optimization: 'POST_ENGAGEMENT', destination: 'ON_POST' },
  reach: { label: 'Reach as many people as possible', objective: 'OUTCOME_AWARENESS', optimization: 'REACH' },
}

// Apps with a Download button: see ./store.ts (links go via clarendon.dev/get/<app>).
export const STORE_LINKS: Record<string, string> = Object.fromEntries(Object.keys(STORE_APPS).map((id) => [id, downloadLink(id)]))

export type Promotion = {
  id: string; app_id: string; post_id: string | null; network: 'meta' | 'tiktok'; platform: string; remote_id: string; permalink: string | null
  goal: Goal | 'views'; daily_budget_cents: number; start_at: string; end_at: string; audience: Audience
  campaign_id: string | null; adset_id: string | null; ad_id: string | null
  status: 'creating' | 'active' | 'paused' | 'ended' | 'failed'; error: string | null; source: string; created_at: string; updated_at: string
}

export const listPromotions = (limit = 60) => rest<Promotion[]>(`studio_promotions?hidden=eq.false&network=eq.meta&order=created_at.desc&limit=${limit}`)
export const getPromotion = async (id: string) => (await rest<Promotion[]>(`studio_promotions?id=eq.${encodeURIComponent(id)}`))[0] ?? null
const insertPromotion = async (row: Partial<Promotion>) =>
  (await rest<Promotion[]>('studio_promotions', { method: 'POST', body: JSON.stringify(row), headers: { Prefer: 'return=representation' } }))[0]
const updatePromotion = async (id: string, patch: Partial<Promotion>) =>
  (await rest<Promotion[]>(`studio_promotions?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH', body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }), headers: { Prefer: 'return=representation' },
  }))[0]

export type PromoteInput = {
  appId: string
  postId?: string | null
  platform: 'facebook' | 'instagram'
  remoteId: string
  permalink?: string | null
  goal: Goal
  dailyBudgetCents: number
  startAt: string
  endAt: string
  audience: Audience
  source?: string
  /** Apple campaign token: the Download button then goes to clarendon.dev/get/<app>?ct=<token>. */
  ctToken?: string
  /** Create everything paused. */
  paused?: boolean
}

export function checkPromote(i: PromoteInput): string[] {
  const out: string[] = []
  if (!PUBLISH_APPS.some((a) => a.id === i.appId)) out.push('Unknown app.')
  if (i.platform !== 'facebook' && i.platform !== 'instagram') out.push('Only Facebook and Instagram posts can be promoted here so far.')
  if (!i.remoteId) out.push('That post hasn’t gone out yet.')
  if (!GOALS[i.goal]) out.push('Pick a goal.')
  if (i.goal === 'downloads' && !STORE_LINKS[i.appId]) out.push('This app isn’t on the App Store yet, so it can’t have a Download button.')
  if (i.goal === 'learn_more' && !learnMoreLink(i.appId, 'instagram')) out.push('This app has no website of its own yet, so it can’t have a Learn more button.')
  if (!Number.isFinite(i.dailyBudgetCents) || i.dailyBudgetCents < LIMITS.minDailyCents) out.push(`Daily budget must be at least $${LIMITS.minDailyCents / 100}.`)
  if (i.dailyBudgetCents > LIMITS.maxDailyCents) out.push(`Daily budget is capped at $${LIMITS.maxDailyCents / 100} (META_MAX_DAILY_USD).`)
  const start = Date.parse(i.startAt), end = Date.parse(i.endAt)
  if (!Number.isFinite(start) || !Number.isFinite(end)) out.push('Pick start and end dates.')
  else {
    if (end - start < 24 * 3600_000) out.push('Run it for at least one day.')
    if (end < Date.now()) out.push('The end date is in the past.')
    const days = Math.ceil((end - Math.max(start, Date.now())) / 864e5)
    if (days * i.dailyBudgetCents > LIMITS.maxTotalCents) out.push(`That’s up to $${((days * i.dailyBudgetCents) / 100).toFixed(0)} in total; the cap per promotion is $${LIMITS.maxTotalCents / 100} (META_MAX_TOTAL_USD).`)
  }
  out.push(...checkAudience(i.appId, i.audience))
  return out
}

/** Facebook publishing returns a post id ("<page>_<post>") for photos / text
 *  and a video id for videos and Reels; ads need the post id. */
async function fbStoryId(pageId: string, remoteId: string) {
  if (remoteId.includes('_')) return remoteId
  try {
    const v = await get(remoteId, { fields: 'post_id' })
    if (v.post_id) return String(v.post_id).includes('_') ? v.post_id : `${pageId}_${v.post_id}`
  } catch { /* fall through */ }
  return `${pageId}_${remoteId}`
}

export async function promote(i: PromoteInput): Promise<Promotion> {
  const app = PUBLISH_APPS.find((a) => a.id === i.appId)!
  const goal = GOALS[i.goal]
  const page = await pageFor(i.appId)
  if (!page) throw new Error(`No Facebook Page found for ${app.name}.`)
  const ig = i.platform === 'instagram' ? await igFor(i.appId) : undefined
  if (i.platform === 'instagram' && !ig) throw new Error(`No Instagram account found for ${app.name}.`)

  const row = await insertPromotion({
    app_id: i.appId, post_id: i.postId ?? null, network: 'meta', platform: i.platform, remote_id: i.remoteId, permalink: i.permalink ?? null,
    goal: i.goal, daily_budget_cents: i.dailyBudgetCents, start_at: new Date(i.startAt).toISOString(), end_at: new Date(i.endAt).toISOString(),
    audience: i.audience, status: 'creating', source: i.source ?? 'web',
  })
  const stamp = new Date().toISOString().slice(0, 10)
  const name = `${app.name} · Boost ${i.platform === 'instagram' ? 'IG' : 'FB'} · ${stamp} · ${row.id.slice(0, 6)}`
  const patch: Partial<Promotion> = {}
  try {
    const status = i.paused ? 'PAUSED' : 'ACTIVE'
    const campaign = await post(`${act()}/campaigns`, {
      name, objective: goal.objective, status, special_ad_categories: [], is_adset_budget_sharing_enabled: false,
    })
    patch.campaign_id = campaign.id
    const eu = i.audience.places.some((p) => (p.type === 'country' ? EU.has(p.key) : false))
    const adset = await post(`${act()}/adsets`, {
      name, campaign_id: campaign.id, status,
      daily_budget: String(i.dailyBudgetCents), billing_event: 'IMPRESSIONS', optimization_goal: goal.optimization,
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP', ...(goal.destination ? { destination_type: goal.destination } : {}),
      start_time: new Date(Math.max(Date.parse(i.startAt), Date.now() + 60_000)).toISOString(), end_time: new Date(i.endAt).toISOString(),
      targeting: targetingSpec(i.audience, i.platform),
      ...(eu ? { dsa_beneficiary: 'Clarendon Labs LLC', dsa_payor: 'Clarendon Labs LLC' } : {}),
    })
    patch.adset_id = adset.id
    const creative = await post(`${act()}/adcreatives`, i.goal === 'downloads' || i.goal === 'learn_more'
      ? await buttonCreative(name, page.id, ig, i)
      : i.platform === 'facebook'
        ? { name, object_story_id: await fbStoryId(page.id, i.remoteId) }
        : { name, object_id: page.id, instagram_user_id: ig, source_instagram_media_id: i.remoteId })
    const ad = await post(`${act()}/ads`, { name, adset_id: adset.id, creative: { creative_id: creative.id }, status })
    patch.ad_id = ad.id
    return await updatePromotion(row.id, { ...patch, status: i.paused ? 'paused' : 'active', error: null })
  } catch (e) {
    const msg = (e as Error).message
    // Don't leave a half-built, spending campaign behind.
    if (patch.campaign_id) await metaSetStatus(patch.campaign_id, 'campaign', 'PAUSED', { app: i.appId, reason: 'promotion_cleanup' }).catch(() => {})
    await updatePromotion(row.id, { ...patch, status: 'failed', error: msg })
    throw new Error(msg)
  }
}

/** Same post, plus a button: "Download" opens the App Store, "Learn more"
 *  opens the app's own site.
 *  Instagram: the existing post keeps its likes and comments.
 *  Facebook: an existing post can't take a new button, so the ad is the same
 *  video with the button (shown only as an ad, not on the Page). */
async function buttonCreative(name: string, pageId: string, ig: string | undefined, i: PromoteInput) {
  const learnMore = i.goal === 'learn_more'
  const link = learnMore ? learnMoreLink(i.appId, i.platform)
    : i.ctToken ? `${downloadLink(i.appId)}?ct=${encodeURIComponent(i.ctToken)}` : STORE_LINKS[i.appId]
  const cta = { type: learnMore ? 'LEARN_MORE' : 'DOWNLOAD', value: { link } }
  if (i.platform === 'instagram') {
    return { name, object_id: pageId, instagram_user_id: ig, source_instagram_media_id: i.remoteId, call_to_action: cta }
  }
  let videoId = i.remoteId
  if (videoId.includes('_')) {
    const att = await get(videoId, { fields: 'attachments{media_type,target}' }).catch(() => null)
    const a = att?.attachments?.data?.[0]
    if (a?.media_type !== 'video' || !a?.target?.id) throw new Error('On Facebook the button works on video posts. Promote the Instagram version, or pick a video post.')
    videoId = String(a.target.id)
  }
  const v = await get(videoId, { fields: 'picture,description' })
  return { name, object_story_spec: { page_id: pageId, video_data: { video_id: videoId, image_url: v.picture, message: v.description ?? '', call_to_action: cta } } }
}

export async function setPromotionStatus(id: string, action: 'pause' | 'resume' | 'stop') {
  const p = await getPromotion(id)
  if (!p) throw new Error('Promotion not found.')
  if (!p.campaign_id) return updatePromotion(id, { status: action === 'resume' ? p.status : 'ended' })
  if (action === 'resume' && p.status === 'ended') throw new Error('This promotion was stopped; start a new one instead.')
  await metaSetStatus(p.campaign_id, 'campaign', action === 'resume' ? 'ACTIVE' : 'PAUSED', { app: p.app_id, reason: `promotion_${action}` })
  return updatePromotion(id, { status: action === 'pause' ? 'paused' : action === 'resume' ? 'active' : 'ended' })
}

/** Hide a failed or finished promotion from the list. Its Meta campaign (if
 *  one was half-built) is archived — never deleted — so spend history stays. */
export async function clearPromotion(id: string) {
  const p = await getPromotion(id)
  if (!p) throw new Error('Promotion not found.')
  if (p.status === 'active' || p.status === 'paused' || p.status === 'creating') throw new Error('Stop it first, then clear it.')
  if (p.campaign_id && p.status === 'failed') await metaSetStatus(p.campaign_id, 'campaign', 'ARCHIVED', { app: p.app_id, reason: 'promotion_clear' }).catch(() => {})
  await rest(`studio_promotions?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ hidden: true, updated_at: new Date().toISOString() }) })
}

/** Clear every failed promotion in one go. */
export async function clearFailed() {
  const rows = await rest<Promotion[]>('studio_promotions?hidden=eq.false&status=eq.failed&select=*')
  for (const r of rows) await clearPromotion(r.id)
  return rows.length
}

export type PromoResults = { spend_cents: number; impressions: number; reach: number; clicks: number; engagements: number; delivery?: string; review?: string }

export async function promotionResults(p: Promotion): Promise<PromoResults | null> {
  if (!p.campaign_id) return null
  try {
    // The ad's own status says whether Meta is still reviewing it (PENDING_REVIEW),
    // rejected it (DISAPPROVED, with the reason) or is showing it (ACTIVE).
    const [ins, camp] = await Promise.all([
      get(`${p.campaign_id}/insights`, { fields: 'spend,impressions,reach,clicks,actions', date_preset: 'maximum' }),
      (p.ad_id ? get(p.ad_id, { fields: 'effective_status,ad_review_feedback' }) : get(p.campaign_id, { fields: 'effective_status' })).catch(() => ({})),
    ])
    const r = ins.data?.[0] ?? {}
    const act = (type: string) => Number((r.actions ?? []).find((a: { action_type: string }) => a.action_type === type)?.value ?? 0)
    return {
      spend_cents: Math.round(Number(r.spend ?? 0) * 100), impressions: Number(r.impressions ?? 0), reach: Number(r.reach ?? 0),
      clicks: Number(r.clicks ?? 0), engagements: act('post_engagement') || act('page_engagement'),
      delivery: (camp as { effective_status?: string }).effective_status,
      review: Object.values(((camp as { ad_review_feedback?: { global?: Record<string, string> } }).ad_review_feedback?.global) ?? {})[0],
    }
  } catch { return null }
}

/** Everything Meta says about why a boost is or isn't delivering, in plain
 *  lines: ad / ad set / campaign status, review feedback, delivery issues,
 *  learning phase, and the ad account's own status. */
export async function diagnosePromotion(id: string): Promise<{ lines: string[]; raw: Record<string, unknown> }> {
  const p = await getPromotion(id)
  if (!p) throw new Error('Promotion not found.')
  const safe = (path: string, fields: string) => get(path, { fields }).catch((e: Error) => ({ error: e.message }))
  const [ad, adset, camp, acct] = await Promise.all([
    p.ad_id ? safe(p.ad_id, 'effective_status,configured_status,ad_review_feedback,issues_info,created_time,updated_time') : Promise.resolve(null),
    p.adset_id ? safe(p.adset_id, 'effective_status,configured_status,issues_info,learning_stage_info,start_time,end_time,daily_budget,targeting') : Promise.resolve(null),
    p.campaign_id ? safe(p.campaign_id, 'effective_status,configured_status,issues_info') : Promise.resolve(null),
    safe(act(), 'account_status,disable_reason,spend_cap,amount_spent,funding_source_details'),
  ])
  const lines: string[] = []
  const st = (x: any) => x?.error ? `error: ${x.error}` : `${x?.effective_status ?? '?'}${x?.configured_status && x.configured_status !== x.effective_status ? ` (set to ${x.configured_status})` : ''}`
  lines.push(`Ad: ${st(ad)}`, `Ad set: ${st(adset)}`, `Campaign: ${st(camp)}`)
  const fb = (ad as any)?.ad_review_feedback
  if (fb) for (const [scope, reasons] of Object.entries(fb)) for (const [k, v] of Object.entries(reasons as Record<string, string>)) lines.push(`Review (${scope}) ${k}: ${v}`)
  for (const [name, x] of [['Ad', ad], ['Ad set', adset], ['Campaign', camp]] as const) {
    for (const i of ((x as any)?.issues_info ?? [])) lines.push(`${name} issue: ${i.error_summary ?? ''} ${i.error_message ?? ''}`.trim())
  }
  const ls = (adset as any)?.learning_stage_info
  if (ls?.status) lines.push(`Learning phase: ${ls.status}${ls.conversions != null ? ` (${ls.conversions} results so far)` : ''}`)
  const a = acct as any
  if (a?.account_status && a.account_status !== 1) lines.push(`Ad account: ${ACCOUNT_STATUS[a.account_status] ?? a.account_status}${a.disable_reason ? ` (reason ${a.disable_reason})` : ''}`)
  if (a?.funding_source_details?.display_string) lines.push(`Paying with: ${a.funding_source_details.display_string}`)
  return { lines, raw: { ad, adset, camp, account: acct } }
}

/** Ends promotions whose end date has passed (kept tidy by the nightly sync). */
export async function closeFinished() {
  const now = new Date().toISOString()
  await rest(`studio_promotions?status=in.(active,paused)&end_at=lt."${now}"`, {
    method: 'PATCH', body: JSON.stringify({ status: 'ended', updated_at: now }),
  }).catch(() => {})
}

// ── Spend sync (Money → Ads) ─────────────────────────────────────────────────

export type MetaCampaignDay = {
  platform: 'meta'; advertiser_id: string; campaign_id: string; campaign_name: string | null; day: string
  spend_cents: number; impressions: number; clicks: number; installs: number; conversions: number; purchase_value_cents: number; currency: string
  app_slug: string | null
  // Campaigns card only (FEAT-CLA-022) — not columns of ad_spend; the cron
  // picks the columns it stores (toAdSpendRow).
  reach?: number; cpm_cents?: number; ctr?: number
  video_views?: number; views15s?: number; views100?: number
}

/** The ad_spend columns of a campaign-day row (drops the card-only extras). */
export function toAdSpendRow(r: MetaCampaignDay) {
  const { reach, cpm_cents, ctr, video_views, views15s, views100, ...row } = r
  void reach; void cpm_cents; void ctr; void video_views; void views15s; void views100
  return row
}

/** Name, status, objective and daily budget per campaign on the shared account. */
export type MetaCampaignInfo = { name: string; status: string; effective_status: string; objective?: string; daily_budget_cents?: number; created_time?: string; start_time?: string }
export async function metaCampaignInfo(): Promise<Map<string, MetaCampaignInfo>> {
  const out = new Map<string, MetaCampaignInfo>()
  if (!token()) return out
  let url: string | null = `${G}/${act()}/campaigns?${new URLSearchParams({ fields: 'id,name,effective_status,objective,daily_budget,created_time,start_time', limit: '200', access_token: token()! })}`
  for (let pages = 0; url && pages < 5; pages++) {
    const body: any = await call(url)
    for (const c of body.data ?? []) out.set(String(c.id), { name: c.name, status: metaStatusWord(c.effective_status), effective_status: c.effective_status, objective: c.objective, daily_budget_cents: c.daily_budget ? Number(c.daily_budget) : undefined,
      created_time: c.created_time, start_time: c.start_time })
    url = body.paging?.next ?? null
  }
  return out
}

/** Campaign × day rows for the shared ad account. The app comes from the
 *  promotion that created the campaign, else the "<App> · …" name prefix
 *  (so campaigns made by hand in Ads Manager split correctly too). */
export async function metaCampaignDays(start: string | 'lifetime', end: string): Promise<MetaCampaignDay[] | { error: string }> {
  if (!token()) return { error: 'META_ACCESS_TOKEN is not set' }
  const promos = await rest<Pick<Promotion, 'app_id' | 'campaign_id'>[]>('studio_promotions?campaign_id=not.is.null&select=app_id,campaign_id').catch(() => [])
  const byCampaign = new Map(promos.map((p) => [p.campaign_id!, p.app_id]))
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  // Business Suite names its own campaigns "[11/6/2026] Promoting https://clarendon.dev/get/<app>?ct=…",
  // so when the name doesn't start with the app, fall back to the /get/<app> link in it (2026-11-12).
  const appFromName = (n: string) =>
    PUBLISH_APPS.find((a) => norm(n).startsWith(norm(a.name)))?.id
    ?? PUBLISH_APPS.find((a) => new RegExp(`/get/${a.id}(?![a-z0-9-])`, 'i').test(n))?.id
    ?? null

  const rows: MetaCampaignDay[] = []
  let url: string | null = `${G}/${act()}/insights?${new URLSearchParams({
    level: 'campaign', time_increment: '1', limit: '500',
    // 'lifetime' = every day Meta still holds (back to the account's first spend).
    ...(start === 'lifetime' ? { date_preset: 'maximum' } : { time_range: JSON.stringify({ since: start, until: end }) }),
    fields: 'campaign_id,campaign_name,spend,impressions,reach,cpm,ctr,clicks,actions,action_values,account_currency,video_play_actions,video_15_sec_watched_actions,video_p100_watched_actions',
    access_token: token()!,
  })}`
  try {
    for (let pages = 0; url && pages < 20; pages++) {
      const body: any = await call(url)
      for (const r of body.data ?? []) {
        const app = byCampaign.get(r.campaign_id) ?? appFromName(r.campaign_name ?? '')
        const kid = !!app && KID_APPS.has(app)
        const sum = (list: any[] | undefined, types: string[]) =>
          (list ?? []).filter((a) => types.includes(a.action_type)).reduce((s, a) => s + Number(a.value ?? 0), 0)
        rows.push({
          platform: 'meta', advertiser_id: adAccountId(), campaign_id: String(r.campaign_id), campaign_name: r.campaign_name ?? null,
          day: r.date_start, spend_cents: Math.round(Number(r.spend ?? 0) * 100), impressions: Number(r.impressions ?? 0), clicks: Number(r.clicks ?? 0),
          installs: kid ? 0 : metaInstalls(r.actions),
          conversions: 0,
          purchase_value_cents: kid ? 0 : Math.round(metaPurchaseValue(r.action_values) * 100),
          currency: r.account_currency ?? 'USD', app_slug: app,
          reach: r.reach != null ? Number(r.reach) : undefined, cpm_cents: r.cpm != null ? Math.round(Number(r.cpm) * 100) : undefined, ctr: r.ctr != null ? Number(r.ctr) : undefined,
          video_views: r.video_play_actions ? sum(r.video_play_actions, ['video_view']) : undefined,
          views15s: r.video_15_sec_watched_actions ? sum(r.video_15_sec_watched_actions, ['video_view']) : undefined,
          views100: r.video_p100_watched_actions ? sum(r.video_p100_watched_actions, ['video_view']) : undefined,
        })
      }
      url = body.paging?.next ?? null
    }
  } catch (e) { return { error: `Meta report failed: ${(e as Error).message}` } }
  return rows
}

/** An ad account's lifetime spend as Meta reports it (cents; deleted campaigns
 *  are in the account total). Defaults to the shared account. Throws when the
 *  token can't read the account. */
export async function metaLifetimeCents(accountId: string = adAccountId()): Promise<number> {
  if (!token()) throw new Error('META_ACCESS_TOKEN is not set')
  const body: any = await get(`act_${accountId.replace(/^act_/, '')}/insights`, { date_preset: 'maximum', fields: 'spend', level: 'account' })
  return Math.round((body.data ?? []).reduce((t: number, r: any) => t + Number(r.spend ?? 0), 0) * 100)
}

/** Every campaign's lifetime total on the shared account. A campaign that never delivered has no entry. Throws when Meta doesn't answer in full. */
export async function metaLifetimeByCampaign(): Promise<Record<string, { spend_cents: number; impressions: number; clicks: number }>> {
  if (!token()) throw new Error('META_ACCESS_TOKEN is not set')
  const out: Record<string, { spend_cents: number; impressions: number; clicks: number }> = {}
  let url: string | null = `${G}/${act()}/insights?${new URLSearchParams({ level: 'campaign', date_preset: 'maximum', limit: '500', fields: 'campaign_id,spend,impressions,clicks', access_token: token()! })}`
  for (let pages = 0; url; pages++) {
    if (pages >= 20) throw new Error('Meta lifetime report has too many pages to read in full')
    const body: any = await call(url)
    if (!Array.isArray(body.data)) throw new Error('Meta lifetime report came back without a list')
    for (const r of body.data) out[String(r.campaign_id)] = { spend_cents: Math.round(Number(r.spend ?? 0) * 100), impressions: Number(r.impressions ?? 0), clicks: Number(r.clicks ?? 0) }
    url = body.paging?.next ?? null
  }
  return out
}

/** The shared ad account's reporting time zone ("America/Chicago"). */
export async function metaTimeZone(): Promise<string | undefined> {
  return (await get(act(), { fields: 'timezone_name' })).timezone_name || undefined
}

/** Ad accounts whose ads were bought inside the Instagram / Facebook app
 *  through the App Store ("Funds for ads"). Their spend is in the Money ledger
 *  as in-app boosts, never in ad_spend. */
export const metaInAppAccounts = () => (process.env.META_INAPP_AD_ACCOUNT_IDS || '863234690988067').split(',').map((s) => s.trim().replace(/^act_/, '')).filter(Boolean)

// ── Saved audience presets (built-ins are in ./presets.ts) ───────────────────

type PresetRow = { id: string; app_id: string; name: string; platform: string | null; goal: string | null; daily_usd: number | null; days: number | null; audience: Audience }

export async function savedPresets(): Promise<AudiencePreset[]> {
  const rows = await rest<PresetRow[]>('studio_audience_presets?order=created_at.asc&limit=200').catch(() => [])
  return rows.map((r) => ({
    id: r.id, appId: r.app_id, name: r.name, saved: true,
    platform: (r.platform ?? undefined) as AudiencePreset['platform'], goal: (r.goal ?? undefined) as AudiencePreset['goal'],
    dailyUsd: r.daily_usd ?? undefined, days: r.days ?? undefined, audience: r.audience,
  }))
}

export async function savePreset(p: { appId: string; name: string; platform?: string; goal?: string; dailyUsd?: number; days?: number; audience: Audience }) {
  const row = { app_id: p.appId, name: p.name.slice(0, 80), platform: p.platform ?? null, goal: p.goal ?? null, daily_usd: p.dailyUsd ?? null, days: p.days ?? null, audience: p.audience }
  return (await rest<PresetRow[]>('studio_audience_presets', { method: 'POST', body: JSON.stringify(row), headers: { Prefer: 'return=representation' } }))[0]
}

export const deletePreset = (id: string) =>
  rest(`studio_audience_presets?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' })
