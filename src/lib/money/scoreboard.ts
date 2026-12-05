// ─── Scoreboard counts (revenue strategy, 2026-11-12) ────────────────────────
//
// SERVER ONLY. The one number each app is judged by. Only YulePick's is
// readable today: exchanges that reached 3 members, from its `memberships`
// table (the same Supabase project the site's `rest` reads; same query the
// /post calendar uses). Everything else returns null = "not measured".

import { rest } from '@/lib/publish/store'
import { GATE_REACH_LABEL, strategyFor, type GateStep } from '@/lib/ads/strategy'
import { reachFromEvents, reachStep, type ReachEvent as Ev } from './gateReach'

const chicagoDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))

/** YulePick exchanges whose 3rd member joined between from and to (ISO days, Chicago, inclusive). null when unreadable. */
export async function yulepickExchanges3(from: string, to: string): Promise<number | null> {
  try {
    const rows = await rest<{ exchange_id: string; joined_at: string | null }[]>('memberships?select=exchange_id,joined_at&order=joined_at.asc&limit=50000')
    if (!Array.isArray(rows)) return null
    const seen = new Map<string, number>()
    let count = 0
    for (const r of rows) {
      const k = (seen.get(r.exchange_id) ?? 0) + 1
      seen.set(r.exchange_id, k)
      if (k !== 3 || !r.joined_at) continue
      const d = chicagoDay(r.joined_at)
      if (d >= from && d <= to) count++
    }
    return count
  } catch { return null }
}

/** Scoreboard count per app over the window; null = not measured. */
export async function scoreboardCounts(from: string, to: string): Promise<Record<string, number | null>> {
  return { yulepick: await yulepickExchanges3(from, to), rolligan: null, gagorder: null, borea: null, jinglewire: null }
}

// ─── YulePick gate step 2: share of new installs that reach an exchange ─────
//
// From app_events (yulepick project): a "new install" is a user_id whose first
// ios / android event falls in the cohort window; "reached" = an
// exchange_created, joined or member_joined event (any platform) within 7 days
// of that first event. The window is the 7 Central-time days ending 7 days ago,
// so every user in it has had their full 7 days. Gate: at least 1 in 5.

const REACHED_NAMES = 'exchange_created,joined,member_joined'

/** All app_events rows the share needs (paged; PostgREST caps a page). null when unreadable. */
async function reachEvents(sinceIso: string): Promise<Ev[] | null> {
  const out: Ev[] = []
  for (let offset = 0; offset < 200000; offset += 1000) {
    const page = await rest<Ev[]>(`app_events?select=user_id,name,platform,created_at&created_at=gte.${encodeURIComponent(sinceIso)}&or=(platform.in.(ios,android),name.in.(${REACHED_NAMES}))&order=id.asc&limit=1000&offset=${offset}`)
    if (!Array.isArray(page)) return null
    out.push(...page)
    if (page.length < 1000) break
  }
  return out
}

let reachCache: { day: string; at: number; step: GateStep | null } | null = null
/** YulePick's gate with step 2 filled from app_events, or undefined when unreadable. Cached 10 minutes. */
export async function yulepickGate(today = chicagoDay(new Date().toISOString())): Promise<GateStep[] | undefined> {
  const base = strategyFor('yulepick')?.gate
  if (!base) return undefined
  let step: GateStep | null = null
  if (reachCache && reachCache.day === today && Date.now() - reachCache.at < 10 * 60_000) step = reachCache.step
  else {
    try {
      // First-seen needs every earlier event of a user: app_events starts 2026-11-12, so read it all (a few thousand rows).
      const events = await reachEvents('2026-11-01T00:00:00Z')
      step = events ? reachStep(reachFromEvents(events, today), GATE_REACH_LABEL) : null
    } catch { step = null }
    reachCache = { day: today, at: Date.now(), step }
  }
  if (!step) return undefined
  return base.map((g) => (g.label === GATE_REACH_LABEL ? step! : g))
}
