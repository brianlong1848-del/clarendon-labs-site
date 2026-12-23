// ─── A campaign's whole run, or "unknown" (2026-12-23) ───────────────────────
//
// Pure, no imports (node:test loads it directly). The rules used to judge a
// quiet week as if it were a campaign's whole life: YulePick's TikTok campaign
// 1882741677458866 ($177.25, 34,506 impressions, Nov 24–28) was reported as
// "never ran" on Dec 7, 14 and 21, with a Delete button.
//
// Known vs unknown. ad_spend stores no zero rows, so "no rows" can mean "never
// delivered" or "never synced", and it is not proof of either. A whole-run
// figure therefore needs one of:
//   ad_spend — the read worked and holds at least one day of this campaign
//   platform — the ad platform answered a lifetime report for the account; a
//              campaign it leaves out has delivered nothing, ever
//   window   — the campaign was created inside a live window that reaches
//              today, so the window is its whole life
// With none of them the answer is undefined (unknown), never 0.

/** One ad_spend day. null = the column was empty, which is not a zero. */
export type StoredDay = { day: string; spend_cents: number; impressions: number | null; clicks: number | null; installs: number | null }
/** A platform's own lifetime total; 'none' = it answered and the campaign has no delivery. */
export type PlatformTotal = { spend_cents: number; impressions: number; clicks: number } | 'none'

export type Lifetime = {
  spend_cents: number
  /** Absent when no source could say. */
  impressions?: number
  clicks?: number
  /** Installs stored in ad_spend; absent when ad_spend holds no rows. */
  installs?: number
  /** First and last day it spent (ISO, the ad account's day). Absent when it never spent or only a total is known. */
  first_day?: string
  last_day?: string
  source: 'ad_spend' | 'platform' | 'window'
}

type Live = { spend_cents: number; impressions?: number; clicks?: number; daily: { day: string; spend_cents: number; impressions?: number; clicks?: number }[] }

/** ad_spend can't settle it alone: no rows, a failed read, or a day with spend but no impressions stored. */
export const needsPlatform = (stored: StoredDay[] | undefined) =>
  !stored?.length || stored.some((d) => d.spend_cents > 0 && d.impressions == null)

const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)
/** Created inside a window that reaches today. One day of slack: `created` is UTC, report days are the account's. */
export function windowIsWholeLife(created: string | undefined, window: { start: string; end: string }, today: string): boolean {
  const day = created?.slice(0, 10)
  if (!day || !/^\d{4}-\d\d-\d\d$/.test(day)) return false
  return window.end >= today && dayBefore(day) >= window.start
}

export function lifetimeOf(i: {
  /** undefined = the read failed. */
  stored?: StoredDay[]
  /** undefined = not asked, or it failed. */
  platform?: PlatformTotal
  live: Live
  wholeLife?: boolean
}): Lifetime | undefined {
  const { stored, platform, live } = i
  const rows = stored ?? []
  if (!rows.length && platform === undefined && !i.wholeLife) return undefined

  // Day by day, the higher of what is stored and what the platform says now:
  // ad_spend syncs nightly, so it can trail the live window, never lead it.
  const days = new Map<string, { spend: number; impressions: number; clicks: number }>()
  const put = (day: string, spend: number, impressions: number, clicks: number) => {
    const d = days.get(day) ?? { spend: 0, impressions: 0, clicks: 0 }
    days.set(day, { spend: Math.max(d.spend, spend), impressions: Math.max(d.impressions, impressions), clicks: Math.max(d.clicks, clicks) })
  }
  for (const r of rows) put(r.day, r.spend_cents, r.impressions ?? 0, r.clicks ?? 0)
  for (const r of live.daily) put(r.day, r.spend_cents, r.impressions ?? 0, r.clicks ?? 0)
  const total = (k: 'spend' | 'impressions' | 'clicks') => Array.from(days.values()).reduce((t, d) => t + d[k], 0)
  const p = platform && platform !== 'none' ? platform : undefined

  const spentDays = Array.from(days).filter(([, d]) => d.spend > 0).map(([day]) => day).sort()
  // Some stored day has spend but no impressions on record, and nothing else fills the gap.
  const gap = platform === undefined && !i.wholeLife && needsPlatform(stored)
  return {
    spend_cents: Math.max(total('spend'), live.spend_cents, p?.spend_cents ?? 0),
    impressions: gap ? undefined : Math.max(total('impressions'), live.impressions ?? 0, p?.impressions ?? 0),
    clicks: gap ? undefined : Math.max(total('clicks'), live.clicks ?? 0, p?.clicks ?? 0),
    installs: rows.length ? rows.reduce((t, r) => t + (r.installs ?? 0), 0) : undefined,
    // Without stored days, the live window's days are only part of the run unless the window is the whole life.
    ...(spentDays.length && (rows.length || i.wholeLife) ? { first_day: spentDays[0], last_day: spentDays[spentDays.length - 1] } : {}),
    source: rows.length ? 'ad_spend' : platform !== undefined ? 'platform' : 'window',
  }
}
