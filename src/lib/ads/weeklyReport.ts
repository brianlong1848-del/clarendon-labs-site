// ─── The weekly ad report's text (FEAT-CLA-023, rewritten 2026-12-23) ────────
//
// Pure: rows in, markdown out (node:test loads it directly). The cron
// (/api/cron/ad-insights) fetches, asks Claude and writes to Drive around it.
//
//   planWeek   — which campaigns belong in this week's report, their verdicts,
//                and whether there is anything for Claude to write about
//   weekHeading, renderWeek — the dated section that goes into the Drive file

import type { CampaignRow } from './campaigns'
import type { Narrative } from './narrative'
import { analyze, isFinished, STAGE_LABEL, stalledHours, VERDICT_LABEL, type Analysis, type MoneyFacts } from './insights.ts'
import { dayRange, lastSpendDay, weeklyPart, wrapUpMark, type Week, type WeeklyPart } from './weekly.ts'

export type WeekPlan = {
  week: Week
  ran: CampaignRow[]
  /** Finished campaigns due their one wrap-up. */
  wrapUps: CampaignRow[]
  /** Switched on for a day or more and known to have had next to no impressions. */
  stuck: CampaignRow[]
  analysis: Analysis
  /** Something delivered this week. False = no Claude call: there is no story to tell. */
  story: boolean
}

const keyOf = (r: Pick<CampaignRow, 'platform' | 'campaign_id'>) => `${r.platform}:${r.campaign_id}`
const delivered = (r: CampaignRow) => r.spend_cents > 0 || (r.impressions ?? 0) > 0

/** `wrapped` = wrappedUp(the report file so far). */
export function planWeek(rows: CampaignRow[], week: Week, wrapped: Map<string, string>, money: Map<string, MoneyFacts> = new Map(), now = Date.now()): WeekPlan {
  const part = new Map<string, WeeklyPart>(rows.map((r) => [keyOf(r), weeklyPart({
    key: keyOf(r), spend_cents: r.spend_cents, impressions: r.impressions, daily: r.daily, last_day: r.lifetime?.last_day,
    finished: isFinished(r, week.end), not_delivering: stalledHours(r, now) != null,
  }, week, wrapped)]))
  // A finished campaign that had its wrap-up gets no advice either. One that never delivered still can ("Delete").
  const analysis = analyze(rows, money, '7d', { weekEnd: week.end, actionsFor: (key) => part.get(key) !== 'left_out' || rows.some((r) => keyOf(r) === key && r.lifetime?.impressions === 0) })
  const of = (p: WeeklyPart) => rows.filter((r) => part.get(keyOf(r)) === p)
  const ran = of('ran'), wrapUps = of('wrap_up')
  return { week, ran, wrapUps, stuck: of('stuck'), analysis, story: [...ran, ...wrapUps].some(delivered) }
}

export const weekHeading = (w: Week) => `## Week of ${dayRange(w.start, w.end)}${w.start.slice(0, 4) === w.end.slice(0, 4) ? `, ${w.end.slice(0, 4)}` : ''} —`

const usd = (c?: number) => (c == null ? '—' : `$${(c / 100).toFixed(2)}`)
const pct = (v?: number) => (v == null ? '—' : `${v.toFixed(2)}%`)
const rate = (v?: number) => (v == null ? '—' : `${Math.round(v * 100)}%`)
const num = (v?: number) => (v == null ? '—' : v.toLocaleString('en-US'))

export function renderWeek(p: WeekPlan, narrative: Narrative | null, errors: string[] = []): string {
  const { week, analysis } = p
  const lines = [`${weekHeading(week)} written by clarendon.dev (FEAT-CLA-023)`, '']
  if (p.story) lines.push(narrative?.summary || '_No Claude write-up this week (rules engine only)._')
  // A platform that didn't answer may have run something: don't state its silence as a fact.
  else lines.push(errors.length ? 'No TikTok or Meta ads show up this week, but not every ad platform could be read, so this may be incomplete (see the data notes).' : 'No TikTok or Meta ads ran this week.')
  lines.push('')

  const byId = new Map((narrative?.campaigns ?? []).map((c) => [c.campaign_id, c]))
  for (const r of [...p.ran, ...p.wrapUps, ...p.stuck]) {
    const i = analysis.campaigns[keyOf(r)]
    const m = i.whole_run ?? i.metrics
    const n = byId.get(r.campaign_id)
    const life = r.lifetime
    const dates = i.whole_run ? `whole run${life?.first_day && life.last_day ? `, ${dayRange(life.first_day, life.last_day)}` : ''}` : dayRange(week.start, week.end)
    lines.push(`### ${r.name} — **${VERDICT_LABEL[i.verdict]}**${i.weakest ? ` (weakest: ${STAGE_LABEL[i.weakest]})` : ''}`)
    lines.push(`- ${r.platform === 'tiktok' ? 'TikTok' : 'Meta'} · ${r.objective ?? 'objective n/a'} · ${r.status ?? 'status n/a'}${r.budget_daily_cents ? ` · ${usd(r.budget_daily_cents)}/day` : ''} · ${dates}: ${[
      `spend ${usd(m.spend_cents)}`, `impressions ${num(m.impressions)}`,
      ...(i.whole_run ? [`clicks ${num(life?.clicks)}`] : []),
      // Kept per window only: a finished campaign has them when its whole run fell inside this week.
      ...(!i.whole_run || m.hook_rate != null || m.hold_rate != null ? [`hook ${rate(m.hook_rate)}`, `hold ${rate(m.hold_rate)}`] : []),
      `CTR ${pct(m.ctr)}`, `CPC ${usd(m.cpc_cents)}`, `CPM ${usd(m.cpm_cents)}`,
      ...(i.whole_run ? [] : [`15-s views ${r.views15s ?? '—'} (${usd(m.cost_per_view15_cents)} each)`, `follows ${r.follows ?? '—'}`, `frequency ${m.frequency?.toFixed(1) ?? '—'}×`]),
      `installs ${m.installs ?? 'not visible'}${m.cpi_cents != null ? ` (CPI ${usd(m.cpi_cents)})` : ''}`,
      ...(m.est_roas != null ? [`est. ROAS ${m.est_roas.toFixed(2)}×`] : []),
    ].join(', ')}`)
    if (!i.whole_run && life && life.spend_cents > r.spend_cents) lines.push(`- Whole run so far: spend ${usd(life.spend_cents)}, impressions ${num(life.impressions)}`)
    lines.push(`- Rules: ${i.reason}`)
    if (n?.why) lines.push(`- Why: ${n.why}`)
    if (n?.try_next) lines.push(`- Try next: ${n.try_next}`)
    const last = i.verdict === 'finished' ? lastSpendDay({ last_day: life?.last_day, daily: r.daily }) : undefined
    if (last) lines.push(wrapUpMark(keyOf(r), last))
    lines.push('')
  }
  if (analysis.actions.length) {
    lines.push('**Actions this week**')
    for (const a of analysis.actions) lines.push(`- ${a.title} — ${a.detail}`)
    lines.push('')
  }
  if (p.story && narrative?.ideas?.length) {
    lines.push('**Ideas**')
    for (const i of narrative.ideas) lines.push(`- ${i.title} — ${i.detail}`)
    lines.push('')
  }
  if (errors.length) lines.push(`_Data notes: ${errors.join(' · ')}_`, '')
  return lines.join('\n').replace(/\s+$/, '')
}
