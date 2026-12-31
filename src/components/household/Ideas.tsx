'use client'
import { useState } from 'react'
import { C, Label, btn } from '@/components/AdminNav'
import { Md, Pill, ago, card, day, moneyColor, pct, post, price, usd, useHousehold } from './shared'
import type { GoalPlan } from '@/lib/household/goal'
import type { IdeasRun, PastIdea } from '@/lib/household/ideas'

// Advisor → goal progress and new investments to consider. Advice only.

type Data = { latest: IdeasRun | null; past: PastIdea[]; goals: GoalPlan[] }

function Goal({ g }: { g: GoalPlan }) {
  const done = g.target_cents > 0 ? Math.min(100, (g.now_cents / g.target_cents) * 100) : 0
  return (
    <div data-card style={{ ...card, display: 'grid', gap: 10 }}>
      <Label>Goal · by {new Date(`${g.by.slice(0, 7)}-15T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Label>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 18, fontWeight: 700 }}>{g.name}</span>
        <span style={{ fontSize: 14, color: C.ink2, fontVariantNumeric: 'tabular-nums' }}>{usd(g.now_cents)} of {usd(g.target_cents)}</span>
      </div>
      <div role="progressbar" aria-label={g.name} aria-valuenow={Math.round(done)} aria-valuemin={0} aria-valuemax={100} style={{ height: 10, borderRadius: 99, background: C.card2, overflow: 'hidden' }}>
        <div style={{ width: `${done}%`, height: '100%', background: C.teal, borderRadius: 99 }} />
      </div>
      <div style={{ fontSize: 13.5, color: C.ink2, lineHeight: 1.55 }}>
        {g.gap_cents === 0 ? 'Reached.' : <>Adding about <b style={{ color: C.ink }}>{usd(g.monthly_growth_cents)} a month</b> gets there if investments grow 7% a year, or {usd(g.monthly_flat_cents)} a month if they don&apos;t grow.
          {g.return_alone_pct != null && g.return_alone_pct > 10 && ` Growth alone would have to be ${g.return_alone_pct.toFixed(0)}% a year, so most of it has to come from adding money.`}</>}
      </div>
    </div>
  )
}

export function Ideas() {
  const { data: d, updating, error, reload } = useHousehold<Data>('/api/household/ideas')
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState<string | null>(null)
  async function look() {
    setBusy(true); setBad(null)
    try { await post('/api/household/ideas'); await reload() } catch (e) { setBad((e as Error).message) }
    setBusy(false)
  }
  const run = d?.latest ?? null
  return (<>
    {d?.goals.map((g) => <Goal key={g.name} g={g} />)}
    <div data-card style={{ ...card, display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Label>New investments to consider</Label>
        {run && <span style={{ fontSize: 12.5, color: C.soft }}>{ago(run.created_at)} · {run.output.screened} companies compared</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          {updating && !busy && <Pill>Updating…</Pill>}
          <button style={{ ...btn('ghost'), padding: '7px 12px' }} disabled={busy} onClick={look}>{busy ? 'Comparing… about a minute' : run ? 'Look again' : 'Find ideas'}</button>
        </span>
      </div>
      {(bad ?? error) && <p style={{ color: C.red, margin: 0, fontSize: 13.5 }}>{bad ?? error}</p>}
      {!run && d && <div style={{ fontSize: 14, color: C.ink2, lineHeight: 1.5 }}>Nothing yet. New ideas arrive every Monday morning, or press &ldquo;Find ideas&rdquo; to look now.</div>}
      {run && <Md text={run.output.summary_md} />}
      {run && run.output.ideas.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 10 }}>
          {run.output.ideas.map((i) => (
            <div key={i.ticker} style={{ border: `1px solid ${C.rule}`, borderRadius: 12, padding: '14px 16px', display: 'grid', gap: 8, alignContent: 'start' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: C.mono, fontSize: 13, fontWeight: 700, color: C.teal }}>{i.ticker}</span>
                <Pill>{i.type === 'fund' ? 'index fund' : 'single stock'}</Pill>
                <span style={{ marginLeft: 'auto', fontSize: 12, color: C.soft }}>{i.confidence} confidence</span>
              </div>
              <div style={{ fontWeight: 650, fontSize: 15 }}>{i.name}</div>
              <div style={{ fontSize: 13, color: C.ink2, fontVariantNumeric: 'tabular-nums' }}>
                {i.amount_cents > 0 ? <b style={{ color: C.ink }}>Up to {usd(i.amount_cents)}</b> : 'For later: no spare cash now'} · {i.price != null ? `${price(i.price)} on ${day(i.price_as_of)}` : 'check the price before buying'}
              </div>
              <div style={{ fontSize: 13.5, color: C.ink2, lineHeight: 1.55 }}>{i.thesis}</div>
              {i.risk && <div style={{ fontSize: 13, color: C.ink2, lineHeight: 1.5 }}><b style={{ color: C.ink }}>Risk:</b> {i.risk}</div>}
              {i.change_my_mind && <div style={{ fontSize: 13, color: C.ink2, lineHeight: 1.5 }}><b style={{ color: C.ink }}>Skip it if:</b> {i.change_my_mind}</div>}
            </div>
          ))}
        </div>
      )}
      {d && d.past.length > 0 && (
        <div style={{ display: 'grid', gap: 6 }}>
          <Label>How earlier stock ideas have done</Label>
          {d.past.map((p) => (
            <div key={p.ticker} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', borderTop: `1px solid ${C.rule}`, paddingTop: 8, fontSize: 13.5, fontVariantNumeric: 'tabular-nums' }}>
              <span style={{ fontFamily: C.mono, fontWeight: 700, width: 60 }}>{p.ticker}</span>
              <span style={{ flex: 1, minWidth: 150, color: C.ink2 }}>since {day(p.suggested)}</span>
              <span style={{ fontWeight: 650, color: moneyColor(p.change_pct) }}>{pct(p.change_pct, 1, true)}</span>
              <span style={{ color: C.soft }}>{p.market_pct == null ? 'S&P 500 n/a' : `S&P 500 ${pct(p.market_pct, 1, true)}`}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ fontSize: 12.5, color: C.soft, lineHeight: 1.5 }}>Compared on earnings, profit, cash and debt from a fixed list of large companies, not the whole market. Our data plan has no fund prices or news. Ideas can lose money; you place every trade.</div>
    </div>
  </>)
}
