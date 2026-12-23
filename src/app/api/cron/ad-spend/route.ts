import { NextResponse } from 'next/server'
import { consoleAuthed } from '@/lib/console'
import { studioDb, type StudioDb } from '@/lib/money/studioDb'
import { tiktokAccountStarts, tiktokCampaignDays, tiktokLifetimeCents } from '@/lib/money/adSpend'
import { adAccountId, closeFinished, metaCampaignDays, metaInAppAccounts, metaLifetimeCents, toAdSpendRow } from '@/lib/ads/meta'
import { appleAdsConfigured, appleCampaignDays } from '@/lib/money/appleAds'
import { LIFETIME_SINCE } from '@/lib/money/adsReport'
import { reconcile, reconcileNotice, type LifetimeAccount, type StoredAccount } from '@/lib/money/adReconcile'
import { appName } from '@/lib/ads/labels'
import { notify } from '@/lib/push/notify'

// Nightly (vercel.json) and the "Sync now" button on Money → Ads: pull every
// app's TikTok campaigns, plus every campaign on the shared Meta ad account and
// every Apple Ads (App Store search) campaign, day by day, into ad_spend. Idempotent: rows are keyed
// on (platform, day, campaign_id), so re-pulling a window just refreshes it,
// which also picks up TikTok's late attribution.
//
// Reconciliation (2026-12-05): after the sync, each ad account's lifetime
// spend as the platform reports it is compared with what ad_spend holds. An
// account more than $1 apart is re-pulled from its first spend (TikTok: the
// day the account was opened; Meta: everything Meta still holds; Apple Ads is
// re-pulled in full every run), and if it is still off a Studio notification
// goes out. ?backfill=1 re-pulls every account from its first spend whether
// or not it is off; ?reconcile=0 skips the check. The answer lists every
// account: platform lifetime, what Money holds, the difference.
//
// Jinglewire is kid-directed: its spend is tracked, but attribution
// (installs, conversions, purchase value) is always zeroed.
// Auth: Vercel Cron's CRON_SECRET bearer, or the signed-in admin session.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_ATTRIBUTION = new Set(['jinglewire'])
// Every app has a TikTok ad account (vault reference_tiktok_business_center); ids from <APP>_TIKTOK_ADVERTISER_ID.
const TIKTOK_APPS = ['rolligan', 'gagorder', 'yulepick', 'borea', 'jinglewire']
  .map((id) => ({ id, advertiserId: process.env[`${id.toUpperCase()}_TIKTOK_ADVERTISER_ID`] || undefined }))

type Outcome = { rows?: number; error?: string; skipped?: string }

async function syncTikTok(db: StudioDb, app: { id: string; advertiserId: string }, start: string, end: string): Promise<Outcome> {
  const pulled = await tiktokCampaignDays(app.id, app.advertiserId, start, end)
  if ('error' in pulled) return { error: pulled.error }
  const rows = NO_ATTRIBUTION.has(app.id)
    ? pulled.map((r) => ({ ...r, installs: 0, conversions: 0, purchase_value_cents: 0 }))
    : pulled
  const now = new Date().toISOString()
  const saved = await db.upsert('ad_spend', rows.map((r) => ({ ...r, owner_id: db.owner, app_slug: app.id, synced_at: now })), 'platform,day,campaign_id')
  return saved.ok ? { rows: rows.length } : { error: saved.error }
}

// Meta: one shared ad account; each campaign row already carries its app.
// Jinglewire rows keep spend only (metaCampaignDays zeroes attribution).
async function syncMeta(db: StudioDb, start: string | 'lifetime', end: string): Promise<Outcome> {
  const meta = await metaCampaignDays(start, end)
  if ('error' in meta) return { error: meta.error }
  if (!meta.length) return { rows: 0 }
  const now = new Date().toISOString()
  const saved = await db.upsert('ad_spend', meta.map((r) => ({ ...toAdSpendRow(r), owner_id: db.owner, synced_at: now })), 'platform,day,campaign_id')
  return saved.ok ? { rows: meta.length } : { error: saved.error }
}

// Apple Ads (platform 'apple'): each row carries its app from the campaign's adamId.
async function syncApple(db: StudioDb, start: string, end: string, includeDeleted: boolean): Promise<Outcome & { byOrg?: Record<string, number> }> {
  let apple = await appleCampaignDays(start, end, { includeDeleted })
  let note: string | undefined
  if ('error' in apple && includeDeleted) {
    // The deleted-campaign filter was refused: pull what the plain report gives and say so.
    note = `deleted campaigns not included (${apple.error})`
    apple = await appleCampaignDays(start, end)
  }
  if ('error' in apple) return { error: apple.error }
  const byOrg: Record<string, number> = {}
  for (const r of apple) byOrg[r.advertiser_id] = (byOrg[r.advertiser_id] ?? 0) + r.spend_cents
  if (!apple.length) return { rows: 0, byOrg, skipped: note }
  const now = new Date().toISOString()
  const saved = await db.upsert('ad_spend', apple.map((r) => ({ ...r, owner_id: db.owner, synced_at: now })), 'platform,day,campaign_id')
  return saved.ok ? { rows: apple.length, byOrg, skipped: note } : { error: saved.error }
}

const failed = (e: unknown) => (e as Error).message

export async function GET(req: Request) {
  const cron = !!process.env.CRON_SECRET && req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`
  if (!cron && !(await consoleAuthed())) return new NextResponse('Unauthorized', { status: 401 })
  const db = studioDb()
  if (!db) return NextResponse.json({ error: 'Studio DB env missing' }, { status: 500 })

  const began = Date.now()
  const q = new URL(req.url).searchParams
  const days = Math.min(Math.max(Number(q.get('days')) || 7, 1), 365)
  const check = q.get('reconcile') !== '0'
  const forceBackfill = q.get('backfill') === '1'
  const end = new Date().toISOString().slice(0, 10)
  const start = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10)

  const results: Record<string, Outcome> = {}
  // TikTok isn't connected until TIKTOK_ACCESS_TOKEN is set: report that once
  // as a note, not a per-app error.
  const tiktokOn = !!process.env.TIKTOK_ACCESS_TOKEN
  if (!tiktokOn) results.tiktok = { skipped: 'not connected yet' }
  const tiktokApps = (tiktokOn ? TIKTOK_APPS : []).filter((a): a is { id: string; advertiserId: string } => !!a.advertiserId)
  for (const app of tiktokOn ? TIKTOK_APPS : []) if (!app.advertiserId) results[app.id] = { skipped: 'no TikTok ad account' }
  for (const app of tiktokApps) results[app.id] = await syncTikTok(db, app, start, end)
  results.meta = await syncMeta(db, start, end)
  // With the check on, Apple Ads is pulled in full (deleted campaigns too): it is small, and the sum is its lifetime.
  let appleByOrg: Record<string, number> | undefined
  if (!appleAdsConfigured()) results.apple = { skipped: 'not connected yet' }
  else {
    const { byOrg, ...outcome } = await syncApple(db, check ? LIFETIME_SINCE : start, end, check)
    results.apple = outcome; appleByOrg = byOrg
  }
  await closeFinished()

  if (!check) return NextResponse.json({ ok: true, window: { start, end }, results })

  // ── Reconciliation: platform lifetime vs ad_spend, per ad account ──
  const read = async (fn: () => Promise<number>): Promise<{ lifetime_cents: number | null; error?: string }> => {
    try { return { lifetime_cents: await fn() } } catch (e) { return { lifetime_cents: null, error: failed(e) } }
  }
  const lifetimes = async (): Promise<LifetimeAccount[] | { error: string }> => {
    const boosts = await db.select<{ merchant: string | null; amount_cents: number }[]>('v_ad_extras', `select=merchant,amount_cents&owner_id=eq.${db.owner}&kind=eq.boost`)
    if (!boosts.ok) return { error: boosts.error }
    const metaBoosts = (boosts.data ?? []).filter((b) => /meta|instagram|facebook/i.test(b.merchant ?? '')).reduce((t, b) => t + Number(b.amount_cents), 0)
    const inApp = metaInAppAccounts()
    const [tiktok, metaShared, metaInApp] = await Promise.all([
      Promise.all(tiktokApps.map(async (a): Promise<LifetimeAccount> => ({ platform: 'tiktok', advertiser_id: a.advertiserId, label: `TikTok · ${appName(a.id)}`, ...(await read(() => tiktokLifetimeCents(a.advertiserId))) }))),
      process.env.META_ACCESS_TOKEN
        ? read(() => metaLifetimeCents()).then((r): LifetimeAccount[] => [{ platform: 'meta', advertiser_id: adAccountId(), label: 'Meta · Clarendon Labs', ...r }])
        : Promise.resolve([] as LifetimeAccount[]),
      process.env.META_ACCESS_TOKEN
        // Split the ledger's Meta boosts across the in-app accounts only when there is one (there is).
        ? Promise.all(inApp.map(async (id): Promise<LifetimeAccount> => ({ platform: 'meta', advertiser_id: id, label: `Meta · in-app ${id}`, against: 'ledger', ledger_cents: inApp.length === 1 ? metaBoosts : undefined, ...(await read(() => metaLifetimeCents(id))) })))
        : Promise.resolve([] as LifetimeAccount[]),
    ])
    const apple = Object.entries(appleByOrg ?? {}).map(([org, cents]): LifetimeAccount => ({ platform: 'apple', advertiser_id: org, label: 'Apple Ads', lifetime_cents: cents }))
    return [...tiktok, ...metaShared, ...metaInApp, ...apple]
  }
  // What ad_spend holds per account. Unreadable must never look like "holds $0": that would
  // flag every account and send a false alarm (it did once, 2026-12-05, before the view's grant).
  const stored = async (): Promise<StoredAccount[] | { error: string }> => {
    const r = await db.select<StoredAccount[]>('v_ad_spend_by_account', `select=platform,advertiser_id,spend_cents&owner_id=eq.${db.owner}`)
    return r.ok ? r.data ?? [] : { error: r.error }
  }

  const held = await stored()
  if ('error' in held) return NextResponse.json({ ok: true, window: { start, end }, results, reconcile_error: held.error })
  const accounts = await lifetimes()
  if ('error' in accounts) return NextResponse.json({ ok: true, window: { start, end }, results, reconcile_error: accounts.error })
  let rows = reconcile(accounts, held)
  const backfilled: Record<string, Outcome> = {}
  // Re-pull from the first spend: the accounts that are off, or all of them on ?backfill=1.
  const wants = (platform: string, id: string) => forceBackfill || rows.some((r) => r.platform === platform && r.advertiser_id === id && r.off && r.against !== 'ledger')
  const tiktokTodo = tiktokApps.filter((a) => wants('tiktok', a.advertiserId))
  if (tiktokTodo.length) {
    let starts: Record<string, string> = {}
    try { starts = await tiktokAccountStarts(tiktokTodo.map((a) => a.advertiserId)) } catch { /* fall back to LIFETIME_SINCE */ }
    for (const app of tiktokTodo) {
      // Leave room to finish inside the function's 60 s; the next run picks up what is left.
      if (Date.now() - began > 40_000) { backfilled[`tiktok:${app.id}`] = { skipped: 'out of time, runs again next sync' }; continue }
      backfilled[`tiktok:${app.id}`] = await syncTikTok(db, app, starts[app.advertiserId] ?? LIFETIME_SINCE, end)
    }
  }
  if (process.env.META_ACCESS_TOKEN && wants('meta', adAccountId())) {
    backfilled.meta = Date.now() - began > 45_000 ? { skipped: 'out of time, runs again next sync' } : await syncMeta(db, 'lifetime', end)
  }
  if (Object.keys(backfilled).length) {
    const after = await stored()
    if ('error' in after) return NextResponse.json({ ok: true, window: { start, end }, results, backfilled, reconcile_error: after.error })
    rows = reconcile(accounts, after)
  }

  const notice = reconcileNotice(rows, end)
  const sent = notice ? await notify({ kind: 'money', title: notice.title, body: notice.body, link: 'studio://money/ads', dedupe: notice.dedupe }) : undefined

  return NextResponse.json({
    ok: true, window: { start, end }, results,
    reconcile: rows, backfilled: Object.keys(backfilled).length ? backfilled : undefined,
    notified: notice ? { ...notice, ...sent } : undefined,
  })
}
