import { NextResponse } from 'next/server'
import { consoleAuthed } from '@/lib/console'
import { PUBLISH_APPS } from '@/lib/publish/platforms'
import { rest } from '@/lib/publish/store'
import { campaignsFor } from '@/lib/ads/campaigns'
import type { MoneyFacts } from '@/lib/ads/insights'
import { attachLifetime, quietMetaRows, reportWeek, spendForService } from '@/lib/ads/lifetimeRead'
import { cachedNarrative, chicagoDay, narrativeConfigured } from '@/lib/ads/narrative'
import { wrappedUp } from '@/lib/ads/weekly'
import { planWeek, renderWeek, weekHeading } from '@/lib/ads/weeklyReport'
import { notify } from '@/lib/push/notify'
import { adsReportForService } from '@/lib/money/adsReport'
import { DRIVE_NAME, MARKETING_FOLDER } from '@/lib/publish/marketing'
import { driveConfigured, findFile, readText, writeText } from '@/lib/drive'
import type { Promotion } from '@/lib/ads/meta'

// ─── Weekly ad write-up → Drive (FEAT-CLA-023) ──────────────────────────────
//
// Every Monday (vercel.json) — or by hand with ?app=<id> from the admin
// session — appends a dated section to Marketing/<App>-ad-insights.md: the
// campaigns that ran in the last full Monday–Sunday (the ad accounts' own
// time zones), verdicts, the figures behind them, Claude's why / try next, and
// the week's actions. A campaign that finished gets one wrap-up on its whole
// run and is then left out; a week with no ads says so in one line, without
// asking Claude. What goes in is decided in src/lib/ads/weeklyReport.ts. The
// site owns those files (Marketing reads them); the service account can only
// update a file Brian created, so a missing file is reported, never created.
// Auth: Vercel Cron's CRON_SECRET bearer, or the signed-in admin session.

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: Request) {
  const cron = !!process.env.CRON_SECRET && req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`
  if (!cron && !(await consoleAuthed())) return new NextResponse('Unauthorized', { status: 401 })
  if (!driveConfigured()) return NextResponse.json({ error: 'Drive isn’t connected (GOOGLE_SERVICE_ACCOUNT_JSON).' }, { status: 500 })
  const only = new URL(req.url).searchParams.get('app')
  const apps = PUBLISH_APPS.filter((a) => !only || a.id === only)
  const day = chicagoDay()
  const promotions = await rest<Pick<Promotion, 'campaign_id' | 'network' | 'goal' | 'audience' | 'daily_budget_cents' | 'start_at' | 'end_at'>[]>('studio_promotions?campaign_id=not.is.null&select=campaign_id,network,goal,audience,daily_budget_cents,start_at,end_at').catch(() => [])
  const results: Record<string, string> = {}
  const weeks: Record<string, { start: string; end: string }> = {}

  for (const app of apps) {
    try {
      const week = weeks[app.id] = await reportWeek(app.id)
      const name = `${DRIVE_NAME[app.id] ?? app.name}-ad-insights.md`
      const file = await findFile(name, MARKETING_FOLDER)
      if (!file) { results[app.id] = `Marketing/${name} doesn’t exist in Drive — create it (any content) and run again.`; continue }
      // Read first: it says whether this week is written, and which campaigns had their wrap-up.
      const before = await readText(file.id)
      if (before.includes(weekHeading(week))) { results[app.id] = `already written for ${week.start} to ${week.end}`; continue }

      const wrapped = wrappedUp(before)
      const { campaigns, errors, metaOk } = await campaignsFor(app.id, week)
      // Meta leaves out a campaign with no delivery this week; one still owed its wrap-up comes back from ad_spend.
      if (metaOk) campaigns.push(...await quietMetaRows(app.id, week, campaigns, wrapped).catch((e) => { errors.push(`Stored spend not read, so a finished Meta campaign may be missing: ${(e as Error).message}`); return [] }))
      await attachLifetime(campaigns, week, spendForService)
      // Installs and ROAS over the same dates as the campaigns' own figures.
      const money = await adsReportForService(7, week).catch(() => null)
      const facts = new Map<string, MoneyFacts>()
      for (const c of money?.campaigns ?? []) facts.set(`${c.platform}:${c.campaign_id}`, { installs: c.installs || undefined, cpi_cents: c.cpi_cents ?? undefined, est_roas: c.est_roas ?? undefined })
      const plan = planWeek(campaigns, week, wrapped, facts)

      const narrative = plan.story && narrativeConfigured()
        ? await cachedNarrative({ app: app.id, range: 'week', window: week, rows: [...plan.ran, ...plan.wrapUps, ...plan.stuck], analysis: plan.analysis, promotions }).catch(() => null) : null
      // Studio push (FEAT-CLA-027): the week's biggest call, Monday morning.
      if (narrative?.headline || narrative?.summary) {
        await notify({ kind: 'insights', appId: app.id, title: `This week · ${app.name}`, body: (narrative.headline ?? narrative.summary).slice(0, 160), link: `studio://grow/ads?app=${app.id}`, dedupe: `insights:${app.id}:${week.start}` }).catch(() => undefined)
      }

      // Read again: Claude can take a minute, and this write replaces the whole file.
      const current = await readText(file.id)
      if (current.includes(weekHeading(week))) { results[app.id] = `already written for ${week.start} to ${week.end}`; continue }
      await writeText(file.id, `${current.replace(/\s+$/, '')}\n\n${renderWeek(plan, narrative, errors)}\n`)
      results[app.id] = `appended to ${name}`
    } catch (e) { results[app.id] = `error: ${(e as Error).message}` }
  }
  return NextResponse.json({ ok: true, day, weeks, results })
}
