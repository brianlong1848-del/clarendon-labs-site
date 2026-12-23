// ─── When the advisor runs ───────────────────────────────────────────────────
//
// Pure, so npm test covers it. The cron calls once a day at 13:00 UTC (07:00
// CST / 08:00 CDT); this decides whether that call writes a brief.
//   weekday (default)  every Monday–Friday, once per Central day
//   weekly             only on `weekday`, at most once in six days
// hour_ct is kept in the setting but not read: the hosting plan's crons are
// daily, so the hour is fixed.

export type Cadence = 'weekday' | 'weekly'
export type AdvisorSchedule = { cadence: Cadence; weekday: number; hour_ct: number }
export type ScheduledKind = 'daily' | 'weekly'
export const DEFAULT_SCHEDULE: AdvisorSchedule = { cadence: 'weekday', weekday: 1, hour_ct: 7 }

const central = (at: Date) => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at)
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return { weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')), day: `${get('year')}-${get('month')}-${get('day')}` }
}

/** Which scheduled brief to write now, or null. `lastAt` = the last scheduled brief of either kind. */
export function dueKind(saved: Partial<AdvisorSchedule> | null | undefined, lastAt: string | null, now = new Date()): ScheduledKind | null {
  const s = { ...DEFAULT_SCHEDULE, ...(saved ?? {}) }
  const today = central(now)
  if (s.cadence === 'weekly') {
    if (today.weekday !== s.weekday) return null
    return !lastAt || now.getTime() - Date.parse(lastAt) > 6 * 86400_000 ? 'weekly' : null
  }
  if (today.weekday === 0 || today.weekday === 6) return null
  return lastAt && central(new Date(lastAt)).day === today.day ? null : 'daily'
}
