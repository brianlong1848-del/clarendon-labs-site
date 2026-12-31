// ─── New investments to consider (Household) ─────────────────────────────────
//
// SERVER ONLY. Scores a fixed list of large companies on reported figures
// (ideaScreen.ts), shows Claude the shortlist plus a few broad index funds and
// the household's own position, and stores 3–6 ideas as an advisor_runs row of
// kind 'ideas'. Claude can only choose from what it was shown, and the amounts
// are capped here, not in the prompt. ADVICE ONLY: nothing places a trade.

import type { StudioDb } from '@/lib/money/studioDb'
import { advisorConfigured, askWithTool } from './claude'
import { goalPlans, type GoalPlan } from './goal'
import { capAmounts, FUNDS, MAX_STOCK_SHARE, rank, shortlist, spareCash, UNIVERSE, type Company, type Metrics, type Ranked } from './ideaScreen'
import { fmpCached, fmpCallsToday, fmpConfigured, quotesFor, refreshQuotes, tickerContext, FMP_DAILY_CAP, type Quote, type TickerContext } from './marketData'
import { buildPicture, isUnseen } from './portfolio'

export type Idea = {
  ticker: string; name: string; type: 'stock' | 'fund'; sector: string
  /** Price when suggested; null for funds, which the free data plan doesn't price. */
  price: number | null; price_as_of: string | null
  amount_cents: number; thesis: string; risk: string; change_my_mind: string; confidence: 'low' | 'medium' | 'high'
}
export type IdeasOutput = { summary_md: string; ideas: Idea[]; screened: number; spare_cents: number; benchmark: { price: number; as_of: string } | null }
export type IdeasRun = { id: string; created_at: string; model: string; output: IdeasOutput }
export type PastIdea = { ticker: string; name: string; suggested: string; price_then: number; price_now: number; as_of: string; change_pct: number; market_pct: number | null }

const MARKET = '^GSPC' // the S&P 500 index; the free plan quotes it, but not the funds that track it
const RESERVE = 40 // calls left for the day's briefs and price refreshes
const DAY = 86400_000
const usd = (c: number) => `$${(c / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export const describeGoal = (g: GoalPlan) =>
  `${g.name}: investment accounts now ${usd(g.now_cents)}, target ${usd(g.target_cents)} by ${g.by} (${g.months} months). To add: ${usd(g.monthly_flat_cents)} a month with no growth, or ${usd(g.monthly_growth_cents)} a month at 7% a year. Growth alone would need ${g.return_alone_pct == null ? 'n/a' : `${g.return_alone_pct.toFixed(0)}%`} a year.`

export async function latestIdeas(db: StudioDb): Promise<IdeasRun | null> {
  const r = await db.select<IdeasRun[]>('advisor_runs', 'select=id,created_at,model,output&kind=eq.ideas&order=created_at.desc&limit=1')
  return r.ok && r.data[0]?.output?.ideas ? r.data[0] : null
}

/** How earlier stock ideas have done since, next to the S&P 500 over the same days. Uses saved prices; never calls FMP. */
export async function pastIdeas(db: StudioDb): Promise<PastIdea[]> {
  const r = await db.select<IdeasRun[]>('advisor_runs', 'select=id,created_at,model,output&kind=eq.ideas&order=created_at.desc&limit=26')
  const runs = (r.ok ? r.data : []).filter((x) => x.output?.ideas)
  // The first time each was suggested: a repeat must not reset its clock.
  const first = new Map<string, { i: Idea; run: IdeasRun }>()
  for (const run of runs) for (const i of run.output.ideas) if (i.price != null) first.set(i.ticker, { i, run })
  if (!first.size) return []
  const q = await quotesFor(db, [...first.keys(), MARKET])
  return Array.from(first.values()).flatMap(({ i, run }) => {
    const now = q[i.ticker]
    if (!now || Date.parse(now.as_of) - Date.parse(run.created_at) < DAY) return []
    const then = run.output.benchmark?.price
    return [{ ticker: i.ticker, name: i.name, suggested: run.created_at, price_then: i.price!, price_now: now.price, as_of: now.as_of, change_pct: (now.price / i.price! - 1) * 100, market_pct: then && q[MARKET] ? (q[MARKET].price / then - 1) * 100 : null }]
  }).sort((a, b) => b.suggested.localeCompare(a.suggested))
}

/** Prices and ratios for the whole list, a few at a time, stopping before the day's calls run out. */
async function screen(db: StudioDb): Promise<{ rows: (Company & Metrics)[]; quotes: Record<string, Quote> }> {
  const lanes = async (items: Company[], work: (c: Company) => Promise<unknown>) => {
    const queue = [...items]
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        if ((await fmpCallsToday(db)).count >= FMP_DAILY_CAP - RESERVE) return
        await work(c)
      }
    }))
  }
  await refreshQuotes(db, [MARKET])
  await lanes(UNIVERSE, (c) => refreshQuotes(db, [c.ticker]))
  const quotes = await quotesFor(db, [MARKET, ...UNIVERSE.map((c) => c.ticker)])
  // A price more than four days old is no basis for an idea (four covers a long weekend).
  const priced = UNIVERSE.filter((c) => quotes[c.ticker] && Date.now() - Date.parse(quotes[c.ticker].as_of) < 4 * DAY)
  const rows: (Company & Metrics)[] = []
  await lanes(priced, async (c) => {
    const r = (await fmpCached<Record<string, unknown>[]>(db, 'ratios-ttm', { symbol: c.ticker }, 6 * 24))?.[0]
    if (r) rows.push({ ...c, price: quotes[c.ticker].price, pe: num(r.priceToEarningsRatioTTM), roe: num(r.returnOnEquityTTM), margin: num(r.netProfitMarginTTM), debt_to_equity: num(r.debtToEquityRatioTTM), fcf_per_share: num(r.freeCashFlowPerShareTTM) })
  })
  return { rows, quotes }
}

const SYSTEM = `You suggest investments for ONE household (two married adults in Illinois, USA) to consider. You are not a licensed adviser. You get their position, a shortlist of companies already scored on reported figures, and a few broad index funds.

Rules:
1. Choose only from <companies> and <funds>. Give 3 to 6 ideas, best first. At least one is a fund, and funds come before single companies: for money this size, a broad fund is the default and a single company is a small extra.
2. Use only the figures given. Never state a price, ratio, fund fee, news item or forecast that is not in the data. An analyst target is an opinion, not a forecast.
3. Never promise or predict returns. Never suggest options, leverage, borrowing, short selling or crypto.
4. Fit the household: their notes and risk comfort, their target mix, and what they already hold. If the target mix or risk comfort is not set, say so in the summary and keep to moderate choices. Where positions are hidden, say an idea may overlap with what is in there.
5. amount_cents is the most to put in, from the spare cash only. A single company is at most ${MAX_STOCK_SHARE * 100}% of investments plus spare cash. If spare cash is 0, give 0 for every idea and say the ideas are for later. Money that belongs in card debt or a Roth IRA first should go there first; a Roth IRA can hold these same investments.
6. The goal maths is done for you. Do not reach for riskier ideas to meet a goal. If growth alone would need more than about 10% a year, say that adding money has to do most of the work.
7. Plain, direct English for two smart non-professionals; gloss any jargon. thesis ≤ 60 words, risk ≤ 35 words, change_my_mind ≤ 30 words, summary ≤ 130 words.

Return ONLY the structured output through the household_ideas tool.`

const text = (description: string) => ({ type: 'string', description })
const TOOL = {
  name: 'household_ideas', description: 'The investment ideas. Always call this exactly once.', strict: true,
  input_schema: {
    type: 'object', additionalProperties: false, required: ['summary_md', 'ideas'],
    properties: {
      summary_md: text('What these ideas are for, how they fit the goal and what comes first.'),
      ideas: {
        type: 'array', description: '3 to 6, best first.',
        items: {
          type: 'object', additionalProperties: false, required: ['ticker', 'thesis', 'risk', 'change_my_mind', 'amount_cents', 'confidence'],
          properties: {
            ticker: text('Exactly as listed.'), thesis: text('Why it suits this household, with the figures that say so.'), risk: text('What could go wrong.'), change_my_mind: text('What would make this a bad idea.'),
            amount_cents: { type: 'integer', description: 'The most to put in, in cents. 0 when nothing is spare.' },
            confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
          },
        },
      },
    },
  },
}

const pct = (v: number | null) => (v == null ? 'n/a' : `${(v * 100).toFixed(1)}%`)
const n1 = (v: number | null) => (v == null ? 'n/a' : v.toFixed(1))
function company(c: Ranked, q: Quote, x: TickerContext | undefined) {
  const g = x?.grades, t = x?.target
  return [
    `${c.ticker} ${c.name} | ${c.sector} | score ${c.score}/100 | price $${c.price} on ${q.as_of.slice(0, 10)}${q.year_low != null && q.year_high != null ? ` (12-month range ${q.year_low}–${q.year_high})` : ''}`,
    `  price/earnings ${n1(c.pe)} · net margin ${pct(c.margin)} · return on equity ${pct(c.roe)} · debt/equity ${n1(c.debt_to_equity)} · free cash flow per share ${n1(c.fcf_per_share)}${x?.profile?.beta != null ? ` · beta ${x.profile.beta}` : ''}`,
    g?.consensus ? `  analysts: ${g.consensus} (buy ${(g.strongBuy ?? 0) + (g.buy ?? 0)}, hold ${g.hold ?? 0}, sell ${(g.sell ?? 0) + (g.strongSell ?? 0)})${t?.targetConsensus ? `, target $${t.targetConsensus}` : ''}` : '',
    x?.news?.length ? `  news: ${x.news.map((n) => `"${n.title}" (${n.site}, ${n.publishedDate?.slice(0, 10)})`).join('; ')}` : '',
  ].filter(Boolean).join('\n')
}

export async function findIdeas(db: StudioDb, requestedBy: string | null = null): Promise<IdeasRun> {
  if (!advisorConfigured()) throw new Error('The advisor isn’t set up yet (ANTHROPIC_API_KEY is not set).')
  if (!fmpConfigured()) throw new Error('Market data isn’t set up yet (FMP_API_KEY is not set).')
  const { rows, quotes } = await screen(db)
  const picks = shortlist(rank(rows))
  if (picks.length < 5) throw new Error('Not enough market data today to compare companies. The daily allowance may be used up; try again tomorrow.')
  const context = new Map<string, TickerContext>()
  for (let i = 0; i < picks.length; i += 4) {
    if ((await fmpCallsToday(db)).count >= FMP_DAILY_CAP - RESERVE) break // the score still stands without analysts' views
    for (const x of await Promise.all(picks.slice(i, i + 4).map((p) => tickerContext(db, p.ticker)))) context.set(x.ticker, x)
  }

  const p = await buildPicture(db)
  const s = p.settings
  const cards = p.accounts.filter((a) => a.account_type === 'credit').reduce((n, a) => n + Math.abs(a.value_cents), 0) // a mortgage isn't due this month
  const spare = spareCash(p.cash.cents, p.cash.avg_monthly_outflow_cents, p.cash.target_months, cards)
  const held: Record<string, number> = {}
  for (const h of p.holdings) if (h.ticker) held[h.ticker] = (held[h.ticker] ?? 0) + h.value_cents
  const prev = await latestIdeas(db)
  const prompt = [
    `Today is ${new Date().toISOString().slice(0, 10)}.`,
    `<household>\nrisk: ${s.risk_note || 'NOT SET'}\ntax: ${s.tax_bracket_note || 'NOT SET'}\ngoals: ${JSON.stringify(s.goals ?? [])}\ntarget mix (%): ${s.target_allocation ? JSON.stringify(s.target_allocation) : 'NOT SET'}\ninvestments ${usd(p.netWorth.investments_cents)} · cash ${usd(p.cash.cents)} · card balances ${usd(cards)}\nspare cash after a ${p.cash.target_months}-month buffer and the cards: ${usd(spare)}\n</household>`,
    `<goal_maths>\n${goalPlans(s.goals, p.netWorth.investments_cents).map(describeGoal).join('\n') || '(no goal measured by investments)'}\n</goal_maths>`,
    `<accounts>\n${p.accounts.filter((a) => a.account_type === 'investment').map((a) => `${a.institution ?? ''} ${a.name ?? ''} (${a.account_subtype ?? 'investment'}) ${usd(a.value_cents)}${isUnseen(a) ? ' | POSITIONS HIDDEN' : ''}`).join('\n') || '(none)'}\n</accounts>`,
    `<holdings>\n${p.holdings.map((h) => `${h.ticker ?? h.name} ${usd(h.value_cents)} (${h.weight.toFixed(1)}%)`).join('\n') || '(none visible)'}\n</holdings>`,
    p.unvested.length ? `<unvested_stock_plan note="on the way from an employer, not owned yet; avoid adding to the same company">\n${p.unvested.map((u) => `${u.ticker ?? u.name} about ${usd(u.value_cents)}`).join('\n')}\n</unvested_stock_plan>` : '',
    `<companies note="best ${picks.length} of ${rows.length} large US-listed companies by score; the score is only a comparison on these figures">\n${picks.map((c) => company(c, quotes[c.ticker], context.get(c.ticker))).join('\n')}\n</companies>`,
    `<funds note="no price data on this plan">\n${FUNDS.map((f) => `${f.ticker} ${f.name}: ${f.what}`).join('\n')}\n</funds>`,
    prev ? `<previous_ideas from="${prev.created_at.slice(0, 10)}">${prev.output.ideas.map((i) => i.ticker).join(', ')}. Keep one that still holds up; don't change for the sake of it.</previous_ideas>` : '',
    'Choose the ideas. Call the household_ideas tool.',
  ].filter(Boolean).join('\n\n')

  const { raw, model, input_tokens, output_tokens } = await askWithTool(SYSTEM, TOOL, prompt, 'the ideas', { effort: 'medium', timeoutMs: 170_000 })
  const o = (raw ?? {}) as { summary_md?: unknown; ideas?: unknown }
  const say = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 800) : '')
  const seen = new Set<string>()
  const ideas: Idea[] = (Array.isArray(o.ideas) ? (o.ideas as Record<string, unknown>[]) : []).flatMap((x) => {
    const ticker = String(x?.ticker ?? '').toUpperCase().trim()
    const stock = picks.find((c) => c.ticker === ticker), fund = FUNDS.find((f) => f.ticker === ticker)
    const c = stock ?? fund
    if (!c || seen.has(ticker) || !say(x.thesis)) return [] // not on the list it was given: dropped, not trusted
    seen.add(ticker)
    const confidence = ['low', 'medium', 'high'].includes(x.confidence as string) ? (x.confidence as Idea['confidence']) : 'medium'
    return [{ ticker, name: c.name, type: stock ? 'stock' as const : 'fund' as const, sector: c.sector, price: stock?.price ?? null, price_as_of: stock ? quotes[ticker].as_of : null, amount_cents: num(x.amount_cents) ?? 0, thesis: say(x.thesis), risk: say(x.risk), change_my_mind: say(x.change_my_mind), confidence }]
  }).slice(0, 6)
  const offered = Array.isArray(o.ideas) ? o.ideas.length : 0
  if (ideas.length < offered) console.warn(`[ideas] kept ${ideas.length} of ${offered}; the rest were not on the list, repeated or had no reason`)
  if (!ideas.length || typeof o.summary_md !== 'string') throw new Error('Claude didn’t return usable ideas.')

  const output: IdeasOutput = {
    summary_md: o.summary_md.trim().slice(0, 3000), ideas: capAmounts(ideas, spare, p.netWorth.investments_cents, held),
    screened: rows.length, spare_cents: spare, benchmark: quotes[MARKET] ? { price: quotes[MARKET].price, as_of: quotes[MARKET].as_of } : null,
  }
  const ins = await db.insert<{ id: string; created_at: string }[]>('advisor_runs', [{ owner_id: db.owner, requested_by: requestedBy, kind: 'ideas', question: null, input_snapshot: { prompt }, output, output_md: output.summary_md, model, input_tokens, output_tokens }])
  if (!ins.ok || !ins.data?.[0]?.id) throw new Error(`Ideas written but couldn’t be saved: ${ins.ok ? 'no id returned' : ins.error}`)
  console.log(`[ideas] run ${ins.data[0].id} by ${model}: ${output.ideas.length} ideas from ${rows.length} companies`)
  return { id: ins.data[0].id, created_at: ins.data[0].created_at ?? new Date().toISOString(), model, output }
}
