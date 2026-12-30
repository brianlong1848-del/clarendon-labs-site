// Run: npm test. Pins the weekly report: every day is in exactly one week, a
// finished campaign gets exactly one wrap-up, and a week with no ads says so.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, commonWeek, dayRange, lastFullWeek, LAST_ZONE, narrativeRange, quietCampaigns, wrappedUp, type SpendDay, type Week } from './weekly.ts'
import { planWeek, renderWeek, weekHeading } from './weeklyReport.ts'
import { scheduleEnded } from './ended.ts'
import type { CampaignRow } from './campaigns.ts'
import type { Lifetime } from './lifetime.ts'

/** Vercel's schedule: Mondays 13:00 UTC. */
const mondays = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T13:00:00Z`) + i * 7 * 86400000))
const ZONES = ['Etc/GMT+6', 'Etc/GMT+5', 'America/Chicago', LAST_ZONE]

test('the report on Monday Dec 21 covers Dec 14–20, not Dec 15–21', () => {
  for (const z of ZONES) assert.deepEqual(lastFullWeek(new Date('2026-12-21T13:00:00Z'), z), { start: '2026-12-14', end: '2026-12-20' })
})

test('consecutive weeks cover every day once, across both clock changes and the year end', () => {
  for (const z of ZONES) for (const [from, n] of [['2026-10-26', 3], ['2026-12-21', 4], ['2027-03-08', 3]] as const) {
    const days = mondays(from, n).flatMap((d) => { const w = lastFullWeek(d, z); return Array.from({ length: 7 }, (_, i) => addDays(w.start, i)) })
    assert.equal(days.length, n * 7)
    days.forEach((d, i) => { if (i) assert.equal(d, addDays(days[i - 1], 1), `${z} ${d}`) })
    for (let i = 0; i < days.length; i += 7) assert.equal(new Date(`${days[i]}T00:00:00Z`).getUTCDay(), 1)
  }
})

test('a week counts only once it is over in the account’s zone, and in every account the app uses', () => {
  const now = new Date('2026-12-21T05:30:00Z')   // Monday 00:30 at GMT-5, still Sunday 23:30 at GMT-6
  assert.equal(lastFullWeek(now, 'Etc/GMT+5').end, '2026-12-20')
  assert.equal(lastFullWeek(now, 'Etc/GMT+6').end, '2026-12-13')
  assert.equal(commonWeek(now, ['Etc/GMT+5', 'Etc/GMT+6']).end, '2026-12-13')
  assert.equal(lastFullWeek(new Date('2026-12-21T13:00:00Z'), 'Not/AZone').end, '2026-12-20')
})

test('dates read as dates, and the report’s write-up has its own cache key', () => {
  assert.equal(dayRange('2026-12-14', '2026-12-20'), 'Dec 14–20')
  assert.equal(dayRange('2026-11-30', '2026-12-06'), 'Nov 30 – Dec 6')
  assert.equal(dayRange('2026-12-28', '2027-01-03'), 'Dec 28, 2026 – Jan 3, 2027')
  assert.equal(weekHeading({ start: '2026-12-14', end: '2026-12-20' }), '## Week of Dec 14–20, 2026 —')
  assert.equal(narrativeRange('7d', { start: '2026-12-14', end: '2026-12-20' }), '7d')
  assert.equal(narrativeRange('week', { start: '2026-12-14', end: '2026-12-20' }), 'week:2026-12-14')
})

test('ended on schedule on Sunday: over in Monday’s report, though the dashboard waits 3 quiet days', () => {
  const now = Date.parse('2026-11-30T13:00:00Z')
  const sets = [{ end_time: '2026-11-30 05:59:59' }], daily = [{ day: '2026-11-29', spend_cents: 2000 }]
  assert.equal(scheduleEnded(sets, daily, now), null)
  assert.equal(scheduleEnded(sets, daily, now, 1), '2026-11-29')
})

// ── A run of weekly reports over one campaign ──
const LIFE: Lifetime = { spend_cents: 17725, impressions: 34506, clicks: 300, installs: 33, first_day: '2026-11-24', last_day: '2026-11-28', source: 'ad_spend' }
const RUN = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28'].map((day) => ({ day, spend_cents: 3545, impressions: 6901, clicks: 60 }))
function rowFor(week: Week, status: string, life: Lifetime | undefined = LIFE): CampaignRow {
  const daily = RUN.filter((d) => d.day >= week.start && d.day <= week.end)
  return { platform: 'tiktok', app_id: 'yulepick', campaign_id: '1882741677458866', name: 'YulePick · Installs · US', objective: 'APP_PROMOTION', status, created: '2026-11-23 12:00:00',
    spend_cents: daily.reduce((t, d) => t + d.spend_cents, 0), impressions: daily.length ? daily.reduce((t, d) => t + d.impressions, 0) : undefined, daily, ads: [], lifetime: life }
}
/** Four Mondays, each report appended to the same file; `statusAt` = the platform's word that morning. */
function reports(statusAt: (i: number) => string) {
  let file = '# YulePick ad insights\n'
  return mondays('2026-11-30', 4).map((now, i) => {
    const week = lastFullWeek(now, 'Etc/GMT+6')
    const plan = planWeek([rowFor(week, statusAt(i))], week, wrappedUp(file), new Map(), now.getTime())
    const text = renderWeek(plan, null)
    file += `\n${text}\n`
    return { plan, text }
  })
}

test('a finished campaign is in exactly one weekly report, with whole-run figures', () => {
  for (const status of ['ended', 'paused']) {
    const out = reports(() => status)
    assert.deepEqual(out.map((r) => r.text.includes('YulePick · Installs · US')), [true, false, false, false], status)
    assert.match(out[0].text, /\*\*Finished\*\*/)
    assert.match(out[0].text, /whole run, Nov 24–28: spend \$177\.25, impressions 34,506/)
    assert.doesNotMatch(out[0].text, /7 days/)
    assert.equal(out[0].plan.story, true)
    for (const r of out.slice(1)) {
      assert.equal(r.plan.story, false)   // no Claude call
      assert.match(r.text, /\nNo TikTok or Meta ads ran this week\.$/)
      assert.doesNotMatch(r.text, /never/i)
    }
  }
})

test('one still switched on the first Monday is wrapped up the week after, once', () => {
  const out = reports((i) => (i ? 'ended' : 'running'))
  assert.deepEqual(out.map((r) => /\*\*Finished\*\*/.test(r.text)), [false, true, false, false])
  assert.match(out[0].text, /Nov 23–29: spend \$177\.25/)
  assert.equal(out[1].plan.story, false)
  assert.match(out[1].text, /No TikTok or Meta ads ran this week\./)
})

test('a campaign that finished weeks before this fix does not come back for a wrap-up', () => {
  const week = { start: '2026-12-21', end: '2026-12-27' }
  const plan = planWeek([rowFor(week, 'ended')], week, new Map(), new Map(), Date.parse('2026-12-28T13:00:00Z'))
  assert.equal(renderWeek(plan, null), '## Week of Dec 21–27, 2026 — written by clarendon.dev (FEAT-CLA-023)\n\nNo TikTok or Meta ads ran this week.')
})

test('it spent again after the week closed: that week is an ordinary one, the next has the wrap-up', () => {
  const week = { start: '2026-11-23', end: '2026-11-27' }
  const plan = planWeek([rowFor(week, 'paused')], week, new Map(), new Map(), Date.parse('2026-11-28T13:00:00Z'))
  assert.deepEqual([plan.ran.length, plan.wrapUps.length], [1, 0])
})

test('a second run of the same campaign gets its own wrap-up', () => {
  const file = '<!-- wrap-up tiktok:1882741677458866 last=2026-11-10 -->'
  const week = { start: '2026-11-23', end: '2026-11-29' }
  assert.equal(planWeek([rowFor(week, 'ended')], week, wrappedUp(file), new Map(), Date.parse('2026-11-30T13:00:00Z')).wrapUps.length, 1)
})

test('a traffic or video view campaign counts as an ad that ran, on either platform', () => {
  const week = { start: '2026-11-23', end: '2026-11-29' }
  for (const platform of ['tiktok', 'meta'] as const) for (const objective of ['TRAFFIC', 'VIDEO_VIEWS', undefined]) {
    const plan = planWeek([{ ...rowFor(week, 'running'), platform, objective }], week, new Map(), new Map(), Date.parse('2026-11-30T13:00:00Z'))
    assert.equal(plan.ran.length, 1)
    assert.doesNotMatch(renderWeek(plan, null), /No TikTok or Meta ads ran/)
  }
})

test('a platform that could not be read, or an unknown whole run, is not reported as a fact', () => {
  const week = { start: '2026-12-14', end: '2026-12-20' }
  const now = Date.parse('2026-12-21T13:00:00Z')
  const text = renderWeek(planWeek([], week, new Map(), new Map(), now), null, ['TikTok (YulePick): timeout'])
  assert.doesNotMatch(text, /No TikTok or Meta ads ran/)
  assert.match(text, /\nNo TikTok or Meta ads show up this week, but not every ad platform could be read/)
  const unknown = planWeek([{ ...rowFor(week, 'running'), lifetime: undefined }], week, new Map(), new Map(), now)
  assert.deepEqual([unknown.stuck.length, unknown.wrapUps.length, unknown.analysis.actions.filter((a) => a.kind === 'delete_campaign').length], [0, 0, 0])
})

// ── Meta: a quiet campaign isn't in the week's rows, only in ad_spend ──
const metaDays = (days: string[]): SpendDay[] => days.map((day) => ({ campaign_id: '77', campaign_name: 'YulePick · Meta', day, spend_cents: 1000 }))
function metaReports(days: string[], statusAt: (i: number) => string, from = '2026-12-28') {
  let file = ''
  return mondays(from, 4).map((now, i) => {
    const week = lastFullWeek(now, 'America/Chicago')
    const stored = metaDays(days.filter((d) => d <= now.toISOString().slice(0, 10)))
    const life: Lifetime = { spend_cents: stored.length * 1000, impressions: stored.length * 500, clicks: 9, first_day: stored[0]?.day, last_day: stored.at(-1)?.day, source: 'ad_spend' }
    const row = (daily: SpendDay[]): CampaignRow => ({ platform: 'meta', app_id: 'yulepick', campaign_id: '77', name: 'YulePick · Meta', objective: 'OUTCOME_APP_PROMOTION', status: statusAt(i), created: '2026-12-01T12:00:00-0600',
      spend_cents: daily.length * 1000, impressions: daily.length * 500, daily, ads: [], lifetime: life })
    const inWeek = stored.filter((d) => d.day >= week.start && d.day <= week.end)
    const rows = inWeek.length ? [row(inWeek)] : []
    const wrapped = wrappedUp(file)
    rows.push(...quietCampaigns(stored, week, new Set(rows.map((r) => `meta:${r.campaign_id}`)), wrapped).map(() => row([])))
    const text = renderWeek(planWeek(rows, week, wrapped, new Map(), now.getTime()), null)
    file += `\n${text}\n`
    return /\*\*Finished\*\*/.test(text)
  })
}

test('a Meta campaign that stopped spending gets exactly one wrap-up, switched off or not', () => {
  const days = ['2026-12-23', '2026-12-24', '2026-12-25']
  assert.deepEqual(metaReports(days, () => 'running'), [false, true, false, false])
  assert.deepEqual(metaReports(days, (i) => (i ? 'paused' : 'running')), [false, true, false, false])
  assert.deepEqual(metaReports(days, () => 'ended'), [true, false, false, false])
  // Spent early Monday, then paused before the report.
  assert.deepEqual(metaReports([...days, '2026-12-28'], () => 'paused'), [false, true, false, false])
})

test('a Meta campaign that stopped before the first new report gets no late wrap-up', () => {
  assert.deepEqual(metaReports(['2026-12-15', '2026-12-20'], () => 'running'), [false, false, false, false])
  assert.deepEqual(metaReports(['2026-11-24', '2026-11-28'], () => 'paused'), [false, false, false, false])
})

test('stored spend not read on Monday: the wrap-up waits a week, so it is written once', () => {
  const [w1, w2] = [{ start: '2026-11-23', end: '2026-11-29' }, { start: '2026-11-30', end: '2026-12-06' }]
  // The platform's total is known, its last day isn't. It had spent that Monday too.
  const first = renderWeek(planWeek([rowFor(w1, 'paused', { spend_cents: 18000, impressions: 35000, clicks: 300, source: 'platform' })], w1, new Map(), new Map(), Date.parse('2026-11-30T13:00:00Z')), null)
  assert.doesNotMatch(first, /\*\*Finished\*\*|<!-- wrap-up/)
  const second = renderWeek(planWeek([rowFor(w2, 'paused', { ...LIFE, last_day: '2026-11-30' })], w2, wrappedUp(first), new Map(), Date.parse('2026-12-07T13:00:00Z')), null)
  assert.match(second, /\*\*Finished\*\*/)
})
