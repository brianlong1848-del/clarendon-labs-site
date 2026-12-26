import { NextResponse } from 'next/server'
import { studioDb } from '@/lib/money/studioDb'
import { advisorConfigured } from '@/lib/household/advisor'
import { findIdeas, latestIdeas } from '@/lib/household/ideas'

// Vercel Cron, Mondays 12:30 UTC, half an hour before the daily brief so that
// brief can weigh them up. No push of its own: the brief's push follows.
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
    const last = await latestIdeas(db)
    if (last && Date.now() - Date.parse(last.created_at) < 2 * 86400_000) return NextResponse.json({ skipped: 'looked in the last two days' })
    const r = await findIdeas(db)
    return NextResponse.json({ ran: r.id, ideas: r.output.ideas.length })
  } catch (e) {
    console.error(`[ideas] ${e instanceof Error ? e.message : e}`)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}
