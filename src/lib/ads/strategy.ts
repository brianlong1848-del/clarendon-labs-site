// ─── Ads strategy layer (Money → Ads, 2026-11-14) ────────────────────────────
//
// Client-safe. Mirrors Drive `Project Instructions/Clarendon-revenue-strategy.md`
// (master project owns that file; change this const when it changes):
// ALL paid ads are paused on purpose since 2026-11-12 until each app's gate
// passes — (1) the first minute is fixed and live in the stores, (2) at least
// 1 in 5 new installs reach the scoreboard's first step over 7 days, (3) Brian
// approves a daily budget. The rules engine (./insights.ts) reads `adsState`:
// a paused app only gets "Leave off" / "Delete dead campaign" / "Reuse this
// creative organically" (and Pause, if something is somehow still spending) —
// never anything that invites spend.
//
// Approved exceptions (2026-12-05): Brian approved Apple search ads on
// 2026-11-29 while install ads stay paused (YulePick $15/day to Dec 24, Gag
// Order and Rolligan $5/day). They sit on the app as `exceptions`, don't change
// its ads_state (install ads are still paused, and the rules engine still never
// suggests more spend), but the banner reads "Install ads paused · search ads
// running" instead of "All paid ads are paused" while any is in its window.

export type AdsState = 'paused' | 'gated' | 'live'
export type GateStepState = 'done' | 'todo' | 'not_measured'
export type GateStep = { label: string; state: GateStepState; value?: string; note?: string }
export type AppStrategy = {
  app_slug: string
  name: string
  ads_state: AdsState
  /** ISO day the state began. */
  since?: string
  /** One line: why it's in this state. */
  note: string
  /** The scoreboard: what to judge spend by (never views, clicks or installs). */
  scoreboard: { label: string; count: number | null; note?: string }
  /** The three-step gate before ad money turns back on. */
  gate: GateStep[]
  /**
   * A dated live test Brian approved. Between `from` (inclusive) and `until`
   * (exclusive) — ISO instants, so the edges land on Central-time midnights —
   * the app reads as 'live' with this `since`/`note` and the budget step done;
   * outside it, the entry's own fields. After `until` it reads as paused again
   * (since `until`'s day, with `after_note`) with no redeploy needed.
   */
  live_test?: { from: string; until: string; since: string; note: string; after_note: string }
  /** Campaigns Brian approved to run while the app's install ads are paused (Apple search ads). */
  exceptions?: AdException[]
}

/**
 * One approved campaign that runs while the app's install ads are paused.
 * Counts as running from `approved` (ISO day) until `until` (ISO instant,
 * exclusive; none = until Brian says stop).
 */
export type AdException = {
  kind: 'search'
  platform: 'apple'
  campaign_id: string
  daily_cents: number
  approved: string
  until?: string
  /** "Apple search ad, $15/day to Dec 24". */
  label: string
}

export const PAUSED_SINCE = '2026-11-12'
/** YulePick's gate step 2, filled from app_events (src/lib/money/scoreboard.ts). */
export const GATE_REACH_LABEL = '≥1 in 5 new installs create or join an exchange (7 days)'

const NOT_MEASURED = 'Not measured yet — the app doesn’t write this to app_events.'
/** Brian approved the Apple search ads on this day (master project, 2026-11-29). */
export const SEARCH_APPROVED = '2026-11-29'

export const STRATEGY: AppStrategy[] = [
  {
    // Holiday install test (Meta $40/day, TikTok US+UK $20/day each) ran 2026-11-24 → 11-30; verdict 2026-12-03.
    app_slug: 'yulepick', name: 'YulePick', ads_state: 'paused', since: '2026-12-01',
    note: 'Install ads paused 2026-12-01 after the Nov 24–30 holiday install test (Meta + TikTok). Approved exception: the Apple search ad (campaign 2145178622, $15/day to Dec 24).',
    scoreboard: { label: 'Exchanges with 3+ members', count: null, note: NOT_MEASURED },
    gate: [
      { label: 'Guest start (1.1.3) live in the stores', state: 'todo', note: 'Waits for Brian’s go (yulepick-ios HANDOFF-activation.md).' },
      // Filled from app_events at request time (src/lib/money/scoreboard.ts → yulepickGateReach).
      { label: GATE_REACH_LABEL, state: 'not_measured', note: NOT_MEASURED },
      { label: 'Brian approves a daily budget', state: 'todo', note: 'Install ads: not yet. Only the Apple search ad ($15/day to Dec 24) is approved.' },
    ],
    exceptions: [{ kind: 'search', platform: 'apple', campaign_id: '2145178622', daily_cents: 1500, approved: SEARCH_APPROVED, until: '2026-12-25T00:00:00-06:00', label: 'Apple search ad, $15/day to Dec 24' }],
  },
  {
    app_slug: 'rolligan', name: 'Rolligan', ads_state: 'paused', since: '2026-11-10',
    note: 'Paused by Brian 2026-11-10. Organic holiday game-night posts only.',
    live_test: {
      from: '2026-11-26T00:00:00-06:00', until: '2026-11-29T00:00:00-06:00', since: '2026-11-26',
      note: 'Thanksgiving install test approved by Brian: TikTok $20/day, Meta $10/day, Nov 26–28 (ends 11:59 PM CT)',
      after_note: 'Paused again 2026-11-29 after the 3-day Thanksgiving install test (Nov 26–28). Organic holiday game-night posts only.',
    },
    scoreboard: { label: 'Games finished', count: null, note: NOT_MEASURED },
    gate: [
      { label: 'First minute fixed and live in the stores', state: 'todo' },
      { label: '≥1 in 5 new installs finish a game (7 days)', state: 'not_measured', note: NOT_MEASURED },
      { label: 'Brian approves a daily budget', state: 'todo', note: 'Install ads: not yet. Only the Apple search ad ($5/day) is approved.' },
    ],
    exceptions: [{ kind: 'search', platform: 'apple', campaign_id: '2145233219', daily_cents: 500, approved: SEARCH_APPROVED, label: 'Apple search ad, $5/day' }],
  },
  {
    app_slug: 'gagorder', name: 'Gag Order', ads_state: 'paused', since: '2026-11-10',
    note: 'Paused by Brian 2026-11-10. Next fix: a round you can see when you download it alone.',
    scoreboard: { label: 'Games reaching round 3', count: null, note: NOT_MEASURED },
    gate: [
      { label: 'Solo first round live in the stores', state: 'todo' },
      { label: '≥1 in 5 new installs reach round 3 (7 days)', state: 'not_measured', note: NOT_MEASURED },
      { label: 'Brian approves a daily budget', state: 'todo', note: 'Install ads: not yet. Only the Apple search ad ($5/day) is approved.' },
    ],
    exceptions: [{ kind: 'search', platform: 'apple', campaign_id: '2145234732', daily_cents: 500, approved: SEARCH_APPROVED, label: 'Apple search ad, $5/day' }],
  },
  {
    app_slug: 'borea', name: 'Borea', ads_state: 'paused', since: PAUSED_SINCE,
    note: 'No paid ads planned. One app at a time: November–December is YulePick.',
    scoreboard: { label: 'Active subscribers', count: null, note: NOT_MEASURED },
    gate: [
      { label: 'First minute fixed and live in the stores', state: 'todo' },
      { label: '≥1 in 5 new installs start a subscription trial (7 days)', state: 'not_measured', note: NOT_MEASURED },
      { label: 'Brian approves a daily budget', state: 'todo' },
    ],
  },
  {
    app_slug: 'jinglewire', name: 'Jinglewire', ads_state: 'paused', since: '2026-10-30',
    note: 'Parked to 2027. Kid-directed: parents only, never attributed.',
    scoreboard: { label: 'Not set while parked', count: null, note: 'Parked to 2027.' },
    gate: [
      { label: 'App back from parking', state: 'todo' },
      { label: 'Funnel counted', state: 'not_measured' },
      { label: 'Brian approves a daily budget', state: 'todo' },
    ],
  },
]

/** One entry as it stands at `now`: applies a dated `live_test` window. */
export function resolveStrategy(s: AppStrategy, now: Date = new Date()): AppStrategy {
  const t = s.live_test
  if (!t) return s
  const at = now.getTime()
  if (at >= Date.parse(t.until)) return { ...s, ads_state: 'paused', since: t.until.slice(0, 10), note: t.after_note }
  if (at < Date.parse(t.from)) return s
  return {
    ...s, ads_state: 'live', since: t.since, note: t.note,
    gate: s.gate.map((g) => (g.label === 'Brian approves a daily budget' ? { ...g, state: 'done' as const } : g)),
  }
}
/** Every app's strategy as it stands at `now` (read this, not STRATEGY, for state). */
export const currentStrategy = (now: Date = new Date()) => STRATEGY.map((s) => resolveStrategy(s, now))

/** An app's ads state. Unknown / shared campaigns count as paused (the strategy covers every paid campaign). */
export function adsState(appSlug: string | null | undefined, now: Date = new Date()): AdsState {
  return strategyFor(appSlug, now)?.ads_state ?? 'paused'
}
export function strategyFor(appSlug: string | null | undefined, now: Date = new Date()) {
  const s = STRATEGY.find((x) => x.app_slug === appSlug)
  return s && resolveStrategy(s, now)
}

/** Approved exceptions in their window at `now`, with the app they belong to. */
export function activeExceptions(now: Date = new Date()): (AdException & { app_slug: string; name: string })[] {
  const at = now.getTime()
  return STRATEGY.flatMap((s) => (s.exceptions ?? [])
    .filter((e) => at >= Date.parse(`${e.approved}T00:00:00-06:00`) && (!e.until || at < Date.parse(e.until)))
    .map((e) => ({ ...e, app_slug: s.app_slug, name: s.name })))
}
/** Is this campaign an approved exception right now? */
export const isApprovedException = (platform: string, campaignId: string, now: Date = new Date()) =>
  activeExceptions(now).some((e) => e.platform === platform && e.campaign_id === campaignId)

/** Every app's install ads are paused (approved search ads may still run: see bannerHeadline). */
export const installAdsPaused = (now: Date = new Date()) => currentStrategy(now).every((s) => s.ads_state === 'paused')
/** No paid ad at all is meant to run: install ads paused and no approved exception in its window. */
export const allPaused = (now: Date = new Date()) => installAdsPaused(now) && activeExceptions(now).length === 0

export type BannerMode = 'all_paused' | 'search_only' | 'by_app'
/**
 * Money → Ads status band headline (web and Studio show this string).
 * Never "All paid ads are paused" while an approved search ad is in its window
 * or search ads spent in the last 7 days.
 */
export function bannerHeadline(now: Date = new Date(), searchSpend7dCents = 0): { mode: BannerMode; headline: string } {
  if (!installAdsPaused(now)) return { mode: 'by_app', headline: 'Paid ads by app' }
  if (activeExceptions(now).length || searchSpend7dCents > 0) return { mode: 'search_only', headline: 'Install ads paused · search ads running' }
  return { mode: 'all_paused', headline: 'All paid ads are paused' }
}
