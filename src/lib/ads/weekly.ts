// ─── The weekly ad report's week, and what goes in it (2026-12-23) ───────────
//
// Pure, no imports (node:test loads it directly).
//
// The week is the last full Monday to Sunday in the ad account's own time zone,
// because that is the zone its report days are in. The report used to cover
// "today minus 6" in UTC, written Monday 13:00 UTC: it caught a few hours of
// that Monday, and the next report started on Tuesday, so most of every Monday
// was in no report at all.

export type Week = { start: string; end: string }

const DAY = 86400000
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
const at = (day: string) => Date.parse(`${day}T00:00:00Z`)
export const addDays = (day: string, n: number) => iso(at(day) + n * DAY)

/** Used when an account's zone can't be read: the last place on earth a day ends, so the week is always over. */
export const LAST_ZONE = 'Etc/GMT+12'

/** The last full Monday–Sunday in `timeZone` at `now`. Calendar arithmetic on the local date, so a clock change can't move it. */
export function lastFullWeek(now: Date, timeZone: string): Week {
  const local = (tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  let today: string
  try { today = local(timeZone) } catch { today = local(LAST_ZONE) }
  const sinceMonday = (new Date(at(today)).getUTCDay() + 6) % 7
  const end = addDays(today, -sinceMonday - 1)
  return { start: addDays(end, -6), end }
}
/** One week for several accounts: the last one that is over in all of them. */
export function commonWeek(now: Date, zones: string[]): Week {
  return (zones.length ? zones : [LAST_ZONE]).map((z) => lastFullWeek(now, z)).reduce((a, b) => (b.start < a.start ? b : a))
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Dec 14–20", "Nov 30 – Dec 6", "Dec 28, 2026 – Jan 3, 2027". */
export function dayRange(start: string, end: string): string {
  const p = (d: string) => ({ y: d.slice(0, 4), m: MON[Number(d.slice(5, 7)) - 1], d: Number(d.slice(8, 10)) })
  const a = p(start), b = p(end)
  if (start === end) return `${a.m} ${a.d}`
  if (a.y !== b.y) return `${a.m} ${a.d}, ${a.y} – ${b.m} ${b.d}, ${b.y}`
  return a.m === b.m ? `${a.m} ${a.d}–${b.d}` : `${a.m} ${a.d} – ${b.m} ${b.d}`
}

/** The `range` a write-up is cached under. The report's week gets its own key, so it never stands in for the dashboard's last-7-days note (or the other way round). */
export const narrativeRange = (range: string, window: Week) => (range === 'week' ? `week:${window.start}` : range)

// ── One wrap-up per finished campaign ───────────────────────────────────────
//
// The report file is the memory: each wrap-up leaves an invisible marker with
// the campaign and its last spend day. A wrap-up is due when the campaign is
// over, its last spend day is in this week or the one before, and the file has
// no marker for that run. The extra week is for a campaign that wasn't known
// to be over yet (or a report that failed); older ones are history and stay out.

export type WeeklyRow = {
  key: string
  spend_cents: number
  impressions?: number
  daily: { day: string; spend_cents: number }[]
  finished: boolean
  not_delivering: boolean
  /** Last spend day of the whole run, when known. */
  last_day?: string
}
export type WeeklyPart = 'ran' | 'wrap_up' | 'stuck' | 'left_out'

const MARK = /<!-- wrap-up (\S+) last=(\d{4}-\d\d-\d\d) -->/g
export const wrapUpMark = (key: string, lastDay: string) => `<!-- wrap-up ${key} last=${lastDay} -->`
/** Wrap-ups already in the report file: campaign → last spend day of the run that was wrapped up. */
export function wrappedUp(file: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const [, key, day] of file.matchAll(MARK)) if ((out.get(key) ?? '') < day) out.set(key, day)
  return out
}
/** Last spend day: the whole run's, else the last one seen this week. */
export const lastSpendDay = (r: Pick<WeeklyRow, 'last_day' | 'daily'>) =>
  r.last_day ?? r.daily.filter((d) => d.spend_cents > 0).map((d) => d.day).sort().at(-1)

export function weeklyPart(r: WeeklyRow, week: Week, wrapped: Map<string, string>): WeeklyPart {
  const ranThisWeek = r.spend_cents > 0 || (r.impressions ?? 0) > 0
  if (!r.finished) return ranThisWeek ? 'ran' : r.not_delivering ? 'stuck' : 'left_out'
  const last = lastSpendDay(r)
  if (!last) return 'left_out'
  if ((wrapped.get(r.key) ?? '') >= last) return 'left_out'
  return last >= addDays(week.start, -7) ? 'wrap_up' : 'left_out'
}

// ── Meta campaigns that went quiet ──────────────────────────────────────────
//
// TikTok lists idle campaigns; Meta's report leaves out one with no delivery in
// the week. A Meta campaign still switched on at its last report would then
// never come back for its wrap-up, so the report asks ad_spend for it.

/** The first week this report covers. A Meta campaign that stopped before it is history: no late wrap-up. */
export const FIRST_REPORT_WEEK = '2026-12-21'
export type SpendDay = { campaign_id: string; campaign_name: string | null; day: string; spend_cents: number }
/** The earliest last spend day that can still be due a wrap-up in this week's report. */
export const quietSince = (week: Week) => { const d = addDays(week.start, -7); return d > FIRST_REPORT_WEEK ? d : FIRST_REPORT_WEEK }
/** Meta campaigns with recent spend that this week's rows don't have and that had no wrap-up for that spend. */
export function quietCampaigns(stored: SpendDay[], week: Week, present: Set<string>, wrapped: Map<string, string>): { campaign_id: string; name: string }[] {
  const last = new Map<string, SpendDay>()
  for (const d of stored) if (Number(d.spend_cents) > 0 && (last.get(d.campaign_id)?.day ?? '') < d.day) last.set(d.campaign_id, d)
  return Array.from(last.values())
    .filter((d) => d.day >= quietSince(week) && !present.has(`meta:${d.campaign_id}`) && (wrapped.get(`meta:${d.campaign_id}`) ?? '') < d.day)
    .map((d) => ({ campaign_id: d.campaign_id, name: d.campaign_name ?? d.campaign_id }))
}
