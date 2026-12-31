import { NextResponse } from 'next/server'
import { consoleAuthed } from '@/lib/console'
import { supabaseServer } from '@/lib/supabase/server'
import { studioDb } from '@/lib/money/studioDb'
import { goalPlans } from '@/lib/household/goal'
import { findIdeas, latestIdeas, pastIdeas } from '@/lib/household/ideas'
import { getSetting } from '@/lib/household/marketData'
import { buildPicture } from '@/lib/household/portfolio'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Investments to consider.
//   GET    the latest ideas, how earlier ones have done, and the maths of any goal measured by investments
//   POST   look again now
// Advice only: nothing here can place a trade.
export async function GET() {
  if (!(await consoleAuthed())) return NextResponse.json({ error: 'not authorised' }, { status: 401 })
  const db = studioDb()
  if (!db) return NextResponse.json({ error: 'studio db not configured' }, { status: 500 })
  try {
    const [latest, past, goals] = await Promise.all([latestIdeas(db), pastIdeas(db), getSetting(db, 'goals')])
    const tracked = Array.isArray(goals) && goals.some((g) => g?.measure === 'investments')
    return NextResponse.json({ latest, past, goals: tracked ? goalPlans(goals, (await buildPicture(db)).netWorth.investments_cents) : [] })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 500 })
  }
}

export async function POST() {
  if (!(await consoleAuthed())) return NextResponse.json({ error: 'not authorised' }, { status: 401 })
  const db = studioDb()
  if (!db) return NextResponse.json({ error: 'studio db not configured' }, { status: 500 })
  const { data: me } = await (await supabaseServer()).auth.getUser()
  try {
    return NextResponse.json(await findIdeas(db, me.user?.id ?? null))
  } catch (e) {
    console.error('[ideas] failed:', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: e instanceof Error ? e.message : 'failed' }, { status: 502 })
  }
}
