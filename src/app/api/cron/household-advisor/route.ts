import { NextResponse } from 'next/server'
import { studioDb } from '@/lib/money/studioDb'
import { advisorConfigured, runAdvisor, scheduledKindDue } from '@/lib/household/advisor'
import { notify } from '@/lib/push/notify'

// Vercel Cron, daily at 13:00 UTC = 07:00 CST / 08:00 CDT (vercel.json; the
// Vercel Hobby plan allows daily crons only, so the hour isn't configurable —
// an hourly schedule failed the deploy). Writes the household brief when
// household_settings.advisor_schedule says one is due (default: every weekday,
// see lib/household/schedule.ts), then sends a Studio push. The push carries no
// figures: it shows on a lock screen.
export const dynamic = 'force-dynamic'
export const maxDuration = 180

export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}` || !process.env.CRON_SECRET) {
    return new NextResponse('Unauthorized', { status: 401 })
  }
  const db = studioDb()
  if (!db) return NextResponse.json({ error: 'studio db not configured' }, { status: 500 })
  if (!advisorConfigured()) return NextResponse.json({ skipped: 'ANTHROPIC_API_KEY not set' })
  try {
    const kind = await scheduledKindDue(db)
    if (!kind) return NextResponse.json({ skipped: 'not due' })
    const r = await runAdvisor(db, kind)
    console.log(`[advisor] ${kind} brief ${r.id}: ${r.output.actions.length} actions`)
    const n = r.output.actions.length
    await notify({ kind: 'household', title: 'Household brief is ready', body: n ? `${n} suggested ${n === 1 ? 'action' : 'actions'} to look at.` : 'Nothing needs doing today.', link: 'studio://household', dedupe: `household-brief:${r.id}` })
    return NextResponse.json({ ran: r.id, actions: r.output.actions.length })
  } catch (e) {
    console.error(`[advisor] ${e instanceof Error ? e.message : e}`)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}
