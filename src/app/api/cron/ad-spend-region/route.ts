import { NextResponse } from 'next/server'
import { consoleAuthed } from '@/lib/console'
import { studioDb } from '@/lib/money/studioDb'
import { tiktokAdvertiserId } from '@/lib/analytics/tiktok'
import { appleRegionDays, metaRegionDays, tiktokRegionDays, type RegionDay, type RegionPull } from '@/lib/ads/regions'

// Nightly (vercel.json), after /api/cron/ad-spend: each platform's delivery by
// country and by region (state / province / UK nation) into ad_spend_region,
// which the country screen reads (/api/analytics/geo). Ad-platform reports
// only; nothing here comes from app users.
//
//   ?days=7 (default; up to 400)   or  ?start=YYYY-MM-DD&end=YYYY-MM-DD
//   ?platform=tiktok|meta|apple    one platform (a long backfill fits in 60 s that way)
//   ?app=yulepick                  one app's TikTok account
//
// Idempotent: rows are keyed on (platform, day, campaign_id, country,
// region_code), so re-pulling a window refreshes it.
// Auth: Vercel Cron's CRON_SECRET bearer, or the signed-in admin session.
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const TIKTOK_APPS = ['rolligan', 'gagorder', 'yulepick', 'borea', 'jinglewire']
const DAY = /^\d{4}-\d{2}-\d{2}$/

export async function GET(req: Request) {
  const cron = !!process.env.CRON_SECRET && req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`
  if (!cron && !(await consoleAuthed())) return new NextResponse('Unauthorized', { status: 401 })
  const db = studioDb()
  if (!db) return NextResponse.json({ error: 'Studio DB env missing' }, { status: 500 })

  const q = new URL(req.url).searchParams
  const days = Math.min(Math.max(Number(q.get('days')) || 7, 1), 400)
  const end = DAY.test(q.get('end') ?? '') ? q.get('end')! : new Date().toISOString().slice(0, 10)
  const start = DAY.test(q.get('start') ?? '') ? q.get('start')! : new Date(Date.parse(`${end}T00:00:00Z`) - (days - 1) * 86400000).toISOString().slice(0, 10)
  const only = q.get('platform')
  const onlyApp = q.get('app')

  // The ad-spend sync has already worked out which app each campaign belongs to.
  const known = await db.select<{ campaign_id: string; app_slug: string | null }[]>('ad_spend', 'select=campaign_id,app_slug&platform=in.(meta,apple)&app_slug=not.is.null&limit=5000')
  const appByCampaign = new Map((known.ok ? known.data : []).map((r) => [r.campaign_id, r.app_slug]))
  const appOf = (id: string) => appByCampaign.get(id) ?? null

  const results: Record<string, { country_rows?: number; region_rows?: number; notes?: string[]; error?: string; skipped?: string }> = {}
  const save = async (key: string, pulled: RegionPull) => {
    if ('error' in pulled) { results[key] = { error: pulled.error }; return }
    const now = new Date().toISOString()
    const rows = pulled.rows.map((r: RegionDay) => ({ ...r, owner_id: db.owner, synced_at: now }))
    for (let i = 0; i < rows.length; i += 500) {
      const saved = await db.upsert('ad_spend_region', rows.slice(i, i + 500), 'platform,day,campaign_id,country,region_code')
      if (!saved.ok) { results[key] = { error: saved.error }; return }
    }
    results[key] = {
      country_rows: rows.filter((r) => r.region_code === '').length, region_rows: rows.filter((r) => r.region_code !== '').length,
      ...(pulled.notes.length ? { notes: pulled.notes } : {}),
    }
  }

  const jobs: Promise<void>[] = []
  if (!only || only === 'tiktok') {
    if (!process.env.TIKTOK_ACCESS_TOKEN) results.tiktok = { skipped: 'not connected yet' }
    else for (const app of TIKTOK_APPS.filter((a) => !onlyApp || a === onlyApp)) {
      const adv = tiktokAdvertiserId(app)
      if (!adv) { results[`tiktok:${app}`] = { skipped: 'no TikTok ad account' }; continue }
      jobs.push(tiktokRegionDays(app, adv, start, end).then((p) => save(`tiktok:${app}`, p)))
    }
  }
  if (!only || only === 'meta') jobs.push(metaRegionDays(start, end, appOf).then((p) => save('meta', p)))
  if (!only || only === 'apple') jobs.push(appleRegionDays(start, end, appOf).then((p) => save('apple', p)))
  await Promise.all(jobs)

  return NextResponse.json({ ok: true, window: { start, end }, results })
}
