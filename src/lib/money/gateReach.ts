// ─── YulePick gate step 2, pure part (Money → Ads, 2026-12-05) ───────────────
//
// No imports (node:test loads it directly); scoreboard.ts reads app_events and
// calls these. A "new install" is a user_id whose first ios / android event is
// in the cohort window; "reached" = an exchange_created, joined or
// member_joined event (any platform) within 7 days of that first event. The
// window is the 7 Central-time days ending 7 days ago, so everyone in it has
// had their full 7 days. Gate: at least 1 in 5, with at least 20 new installs.

const chicagoDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
export type ReachStep = { label: string; state: 'done' | 'todo'; value: string; note: string }

export const REACH_TARGET = 0.2
/** Below this many new installs the share is shown but the step isn't marked done. */
export const REACH_MIN_COHORT = 20
const REACHED = new Set(['exchange_created', 'joined', 'member_joined'])
const DAY = 86400000

export type ReachEvent = { user_id: string | null; name: string; platform: string | null; created_at: string }

/** Pure: the cohort share from raw events. `today` is a Central-time ISO day. */
export function reachFromEvents(events: ReachEvent[], today: string): { from: string; to: string; cohort: number; reached: number } {
  const shift = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10)
  const from = shift(today, -13), to = shift(today, -7)
  const first = new Map<string, number>()
  for (const e of events) {
    if (!e.user_id || (e.platform !== 'ios' && e.platform !== 'android')) continue
    const t = Date.parse(e.created_at)
    const f = first.get(e.user_id)
    if (f == null || t < f) first.set(e.user_id, t)
  }
  const cohort = new Map<string, number>()
  for (const [u, t] of first) { const d = chicagoDay(new Date(t).toISOString()); if (d >= from && d <= to) cohort.set(u, t) }
  const reachedUsers = new Set<string>()
  for (const e of events) {
    if (!e.user_id || !REACHED.has(e.name)) continue
    const t0 = cohort.get(e.user_id)
    if (t0 == null) continue
    const t = Date.parse(e.created_at)
    if (t >= t0 && t < t0 + 7 * DAY) reachedUsers.add(e.user_id)
  }
  return { from, to, cohort: cohort.size, reached: reachedUsers.size }
}

/** Pure: the gate step for a cohort result. */
export function reachStep(r: { from: string; to: string; cohort: number; reached: number }, label: string): ReachStep {
  const share = r.cohort ? r.reached / r.cohort : 0
  const pctText = `${Math.round(share * 100)}%`
  const value = r.cohort ? `${pctText} (${r.reached} of ${r.cohort})` : 'no new installs'
  const span = `New iPhone + Android users first seen ${r.from} → ${r.to}, each with 7 full days. Counts exchange_created / joined in app_events.`
  if (r.cohort < REACH_MIN_COHORT) return { label, state: 'todo', value, note: `${span} Too few new installs to call it (under ${REACH_MIN_COHORT}).` }
  return { label, state: share >= REACH_TARGET ? 'done' : 'todo', value, note: `${span} Target 1 in 5 (20%).` }
}

