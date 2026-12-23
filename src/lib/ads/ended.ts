// ─── Ended by schedule (Money → Ads, 2026-12-05) ────────────────────────────
//
// Client-safe, no imports (node:test loads it directly). Meta leaves a campaign
// ACTIVE after every one of its ad sets has passed its end time (YulePick's
// Nov 24–30 holiday campaigns), so it read "Running" and a paused app's rules
// asked Brian to pause it. campaigns.ts calls this with the campaign's ad sets
// and daily spend and, on a hit, marks the campaign (and its ads) 'ended'.

/** A campaign whose ad sets all ended counts as over after this many days without spend. */
export const ENDED_QUIET_DAYS = 3

const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
/** Meta's "2026-11-30T23:59:00-0600", TikTok's "2026-12-01 05:59:59" (UTC) and plain ISO → ms. */
function when(s?: string | null): number | undefined {
  if (!s) return undefined
  const iso = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? `${s.replace(' ', 'T')}Z` : s.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')
  const t = Date.parse(iso)
  return Number.isFinite(t) ? t : undefined
}

/**
 * Over by its own schedule: every ad set has an end time in the past (archived
 * or deleted ones don't count against it), and nothing was spent on the last
 * `quietDays` days (Central time, today included). Returns the last ad
 * set's end day (ISO, Central), or null when it isn't over.
 */
export function scheduleEnded(
  adsets: { end_time?: string | null; status?: string | null }[] | undefined,
  daily: { day: string; spend_cents: number }[],
  now = Date.now(),
  /** The weekly report passes 1: its days stop on Sunday, so on Monday "quiet for 3 days" would hide a campaign that ended on schedule that weekend. */
  quietDays = ENDED_QUIET_DAYS,
): string | null {
  if (!adsets?.length) return null
  let last = 0
  for (const a of adsets) {
    if (a.status === 'ARCHIVED' || a.status === 'DELETED') continue
    const t = when(a.end_time)
    if (t == null || t > now) return null
    last = Math.max(last, t)
  }
  const quietFrom = dayKey(new Date(now - (quietDays - 1) * 86400000))
  if (daily.some((d) => d.day >= quietFrom && d.spend_cents > 0)) return null
  return dayKey(new Date(last || now))
}
