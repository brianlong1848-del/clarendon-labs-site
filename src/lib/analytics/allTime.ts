// ─── All-time installs + proceeds per app (Apps tiles) ───────────────────────
//
// SERVER ONLY. What the Apps tiles on clarendon.dev/admin and in the Studio app
// lead with: every install and every dollar of proceeds since the app's first
// month, across the App Store (appstore.ts: monthly reports + this month's
// dailies), Google Play (googleplay.ts: every report since PLAY_SINCE) and the
// website (Stripe rows in the studio `revenue` table, test purchases left out).
// The 7-day figures stay on the card as the secondary line.

import { studioDb } from '../money/studioDb.ts'

export type ChannelTotal = { installs: number; proceeds: number; since?: string }
export type AllTime = {
  /** First-time installs, App Store + Google Play. */
  installs: number
  /** Proceeds in USD: App Store + Google Play + website. */
  proceeds: number
  /** First month with an install or a sale on any channel ('2026-07'); null when there is nothing yet. */
  since: string | null
  /** Proceeds by channel. A channel is absent when the app isn't sold there or its numbers couldn't be read. */
  apple?: number
  play?: number
  website?: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Adds the channels up. Undefined when no channel could be read at all (the tile then keeps its 7-day figure). */
export function combineAllTime(parts: { apple?: ChannelTotal | null; play?: ChannelTotal | null; website?: ChannelTotal | null }): AllTime | undefined {
  const { apple, play, website } = parts
  if (!apple && !play && !website) return undefined
  const since = [apple?.since, play?.since, website?.since].filter((s): s is string => !!s).sort()[0] ?? null
  return {
    installs: (apple?.installs ?? 0) + (play?.installs ?? 0),
    proceeds: round2((apple?.proceeds ?? 0) + (play?.proceeds ?? 0) + (website?.proceeds ?? 0)),
    since,
    ...(apple ? { apple: round2(apple.proceeds) } : {}),
    ...(play ? { play: round2(play.proceeds) } : {}),
    ...(website ? { website: round2(website.proceeds) } : {}),
  }
}

type RevenueRow = { app_slug: string | null; period: string; proceeds_cents: number }

/** Website (Stripe) proceeds per app from revenue rows; a refund-only app can go negative. */
export function websiteTotals(rows: RevenueRow[]): Record<string, ChannelTotal> {
  const cents = new Map<string, { cents: number; first: string }>()
  for (const r of rows) {
    if (!r.app_slug) continue
    const x = cents.get(r.app_slug) ?? { cents: 0, first: r.period }
    x.cents += Number(r.proceeds_cents) || 0
    if (r.period < x.first) x.first = r.period
    cents.set(r.app_slug, x)
  }
  return Object.fromEntries(Array.from(cents, ([slug, x]) => [slug, { installs: 0, proceeds: x.cents / 100, since: x.first.slice(0, 7) }]))
}

let cache: { at: number; v: Promise<Record<string, ChannelTotal> | null> } | null = null
/** Website proceeds per app slug, all time, from the studio revenue table (10-minute cache).
 *  Null when the studio database isn't configured or the read failed. */
export function websiteAllTime(): Promise<Record<string, ChannelTotal> | null> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.v
  const v = (async () => {
    const db = studioDb()
    if (!db) return null
    const res = await db.select<RevenueRow[]>('revenue', 'select=app_slug,period,proceeds_cents&source=eq.stripe&is_test=is.false&app_slug=not.is.null&limit=10000')
    return res.ok ? websiteTotals(res.data) : null
  })().catch(() => null)
  cache = { at: Date.now(), v }
  v.then((x) => { if (!x) cache = null })
  return v
}
