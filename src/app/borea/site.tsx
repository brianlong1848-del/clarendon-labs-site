'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { OrbState } from './orb'
import { NOTHING, calm, useOrb, useTween } from './use-orb'
import { Photos } from './photos'
import { Health } from './health'
import { APP_STORE_URL, DAY, DINNERS, PRIVACY_URL, SOCIAL, TARGET, TERMS_URL, type Copy, type Food, type PaceKey } from './copy'
import { ProteinChart, WeightChart } from './charts'

// The page is one orb doing the app's four jobs: it holds the day, it answers,
// it sits on the plan line, and it closes the page.

const add = (a: Food, b: Food) => a.map((v, i) => v + b[i]) as Food
const NONE: Food = [0, 0, 0, 0]
const shares = (f: Food) => [1, 2, 3].map((i) => f[i] / TARGET[i]) as [number, number, number]

/** Eaten by the end of each step. -1 is the hero, which shows the middle of the day. */
function dayAt(step: number, pick: number): { eaten: Food; before: Food | null; lit: number; energy: number } {
  const upTo = (n: number) => DAY.slice(0, n).reduce(add, NONE)
  if (step === 0) return { eaten: NONE, before: null, lit: 0, energy: 1.5 }
  if (step === 1) return { eaten: upTo(1), before: null, lit: 0.24, energy: 1.2 }
  if (step === 2) return { eaten: upTo(2), before: null, lit: 0.36, energy: 1.15 }
  if (step < 4) return { eaten: upTo(3), before: null, lit: 0.64, energy: 1.1 }
  const full = add(upTo(3), DINNERS[pick])
  if (step === 4) return { eaten: full, before: upTo(3), lit: 0.93, energy: 1.1 }
  return { eaten: full, before: null, lit: 1, energy: 1.3 }
}

function Count({ value, locale }: { value: number; locale: string }) {
  return <>{useTween(value).toLocaleString(locale)}</>
}

const Badge = ({ c }: { c: Copy }) => (
  <a className="badge" href={APP_STORE_URL} aria-label={c.get}><img src={c.badge} alt="" width={156} height={52} /></a>
)

/** The calories orb and its three glasses, at one moment of the example day. */
function Stage({ c, step, pick }: { c: Copy; step: number; pick: number }) {
  const now = dayAt(step, pick)
  const state: OrbState = {
    lit: now.lit, hem: 0.13, energy: now.energy, voice: 0, swirl: -1,
    fill: shares(now.eaten), was: now.before ? shares(now.before) : NOTHING,
  }
  // The glasses fill once as the page opens.
  const { host, canvas, scene } = useOrb({ ...state, lit: 0, fill: NOTHING })
  const opened = useRef(false)
  const key = JSON.stringify(state)
  useEffect(() => {
    scene.current?.set(JSON.parse(key), opened.current ? 900 : 1900)
    opened.current = true
  }, [key, scene])

  const names = [c.glass.protein, c.glass.carbs, c.glass.fat]
  return (
    <div className="stage-col">
      <div className="stage" ref={host}>
        <canvas ref={canvas} aria-hidden="true" />
        <div className="orb" data-orb>
          <p className="orb-n"><b><Count value={TARGET[0] - now.eaten[0]} locale={c.locale} /></b><span>{c.glass.left}</span></p>
        </div>
        <ul className="glasses">
          {names.map((n, i) => (
            <li key={n} className={`m${i}`}>
              <div className="glass" data-glass={i} style={{ '--f': shares(now.eaten)[i] } as CSSProperties}>
                <b><Count value={TARGET[i + 1] - now.eaten[i + 1]} locale={c.locale} /><i>g</i></b>
              </div>
              <strong>{n}</strong>
              <span>{now.eaten[i + 1]} {c.glass.of} {TARGET[i + 1]} g</span>
            </li>
          ))}
        </ul>
        <p className="example">{c.glass.example}</p>
      </div>
    </div>
  )
}

const JUMP = ['#photos', '#balance', '#health']

const Hero = ({ c }: { c: Copy }) => (
  <section className="day first">
    <header className="hero">
      <h1>{c.hero.h1}</h1>
      <p className="lead">{c.hero.p}</p>
      <div className="acts"><Badge c={c} /><a href="#coach">{c.hero.coach}</a></div>
      <p className="fine">{c.hero.note}</p>
    </header>
    <Stage c={c} step={-1} pick={0} />
    <ul className="jump">{c.hero.jump.map((t, i) => <li key={t}><a href={JUMP[i]}>{t}</a></li>)}</ul>
  </section>
)

function Day({ c }: { c: Copy }) {
  const [step, setStep] = useState(0)
  const [pick, setPick] = useState(0)
  const steps = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const read = () => {
      const els = steps.current?.children
      if (!els) return
      const line = innerHeight * (innerWidth < 900 ? 0.66 : 0.62)
      let s = 0
      for (let i = 0; i < els.length; i++) if (els[i].getBoundingClientRect().top < line) s = i
      setStep(s)
    }
    read()
    addEventListener('scroll', read, { passive: true })
    addEventListener('resize', read)
    return () => { removeEventListener('scroll', read); removeEventListener('resize', read) }
  }, [])

  return (
    <section className="day" id="day">
      <Stage c={c} step={step} pick={pick} />
      <div className="steps" ref={steps}>
        {c.day.steps.map((s, i) => (
          <article key={s.time} className="step">
            <p className="time">{s.time}</p>
            <h2>{s.h}</h2>
            {s.said && (
              <div className="said">
                <p>{s.said}</p>
                <Macros f={DAY[i - 1]} c={c} />
              </div>
            )}
            <p>{s.p}</p>
          </article>
        ))}
        <article className="step" id="balance">
          <p className="time">{c.day.balance.time}</p>
          <h2>{c.day.balance.h}</h2>
          <p>{c.day.balance.p}</p>
          <div className="dinners" role="group" aria-label={c.day.pick}>
            {c.day.dinners.map((d, i) => (
              <button key={d} type="button" aria-pressed={i === pick} onClick={() => setPick(i)}>
                <span>{d}</span><Macros f={DINNERS[i]} c={c} />
              </button>
            ))}
          </div>
        </article>
        <article className="step">
          <p className="time">{c.day.evening.time}</p>
          <h2>{c.day.evening.h}</h2>
          <p>{c.day.evening.p}</p>
        </article>
      </div>
    </section>
  )
}

const Macros = ({ f, c }: { f: Food; c: Copy }) => (
  <span className="macros">
    <b>{f[0]} kcal</b>
    <span className="m0">{f[1]} g {c.glass.protein.toLowerCase()}</span>
    <span className="m1">{f[2]} g {c.glass.carbs.toLowerCase()}</span>
    <span className="m2">{f[3]} g {c.glass.fat.toLowerCase()}</span>
  </span>
)

const COACH: OrbState = { lit: 1, hem: -0.1, energy: 1.15, voice: 0.4, swirl: 0, fill: NOTHING, was: NOTHING }

/** One line, one word after another, the way the coach says it. */
const Said = ({ text, from = 0 }: { text: string; from?: number }) => (
  <>{text.split(' ').map((w, i) => <span key={i} className="w" style={{ '--i': from + i } as CSSProperties}>{w} </span>)}</>
)

function Coach({ c }: { c: Copy }) {
  // -1 until the section is reached: then the first question asks itself.
  const [ask, setAsk] = useState(-1)
  const [thinking, setThinking] = useState(false)
  const [marked, setMarked] = useState(false)
  const { host, canvas, scene } = useOrb(COACH)
  const talk = useRef<HTMLDivElement>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const choose = useCallback((i: number) => {
    timers.current.forEach(clearTimeout)
    setAsk(i)
    setMarked(false)
    if (calm()) return
    setThinking(true)
    scene.current?.set({ ...COACH, hem: -0.15, swirl: 0.8, energy: 1.3 }, 600)
    timers.current = [
      setTimeout(() => { setThinking(false); scene.current?.set({ ...COACH, energy: 1.7, voice: 1.6 }, 500) }, 1300),
      setTimeout(() => scene.current?.set(COACH, 1400), 3400),
    ]
  }, [scene])
  useEffect(() => {
    const held = timers
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      choose(0)
    }, { threshold: 0.35 })
    if (talk.current) io.observe(talk.current)
    return () => { io.disconnect(); held.current.forEach(clearTimeout) }
  }, [choose])
  const a = c.coach.asks[Math.max(0, ask)]
  const words = a.a.split(' ').length
  return (
    <section className="coach" id="coach">
      <div className="coach-top">
        <div className="solo" ref={host}><canvas ref={canvas} aria-hidden="true" /><div className="orb" data-orb /></div>
        <div>
          <h2>{c.coach.h2}</h2>
          <p className="lead">{c.coach.p}</p>
          <ul className="can">{c.coach.can.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      </div>
      <div className="talk" ref={talk}>
        <div className="asks" role="group" aria-label={c.coach.pick}>
          <strong>{c.coach.pick}</strong>
          {c.coach.asks.map((q, i) => (
            <button key={q.q} type="button" aria-pressed={i === ask} onClick={() => choose(i)}>{q.q}</button>
          ))}
          <p className="fine">{c.coach.note}</p>
        </div>
        <div className="thread" aria-live="polite" aria-busy={thinking}>
          {ask >= 0 && <p className="mine" key={`q${ask}`}>{a.q}</p>}
          {thinking && <p className="dots" aria-label={c.coach.thinking}><i /><i /><i /></p>}
          {ask >= 0 && !thinking && (
            <div className="answer" key={`a${ask}`}>
              <h3><Said text={a.a} /></h3>
              <p><Said text={a.p} from={words} /></p>
              {a.chart === 'protein' && <ProteinChart title={a.chartTitle!} c={c} />}
              {a.chart === 'weight' && <WeightChart title={a.chartTitle!} c={c} />}
              {a.act && (marked
                ? <p className="did">{a.done} <button type="button" className="text" onClick={() => setMarked(false)}>{a.undo}</button></p>
                : <button type="button" className="solid" onClick={() => setMarked(true)}>{a.act}</button>)}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// Day 31 of 80, from 184 lb to 170 lb. The same start, three ways it can go.
const PACES: Record<PaceKey, number> = { on: 178.4, behind: 179.4, fast: 173.8 }
const X = (d: number) => (d / 80) * 100
const Y = (w: number) => ((184 - w) / 14) * 100
const PLAN: OrbState = { lit: 1, hem: 0.16, energy: 1.15, voice: 0, swirl: -1, fill: NOTHING, was: NOTHING }

function Plan({ c }: { c: Copy }) {
  const [pace, setPace] = useState<PaceKey>('on')
  const [playing, setPlaying] = useState(false)
  const { host, canvas, scene } = useOrb(PLAN)
  const audio = useRef<HTMLAudioElement | null>(null)
  const graph = useRef<{ ctx: AudioContext; an: AnalyserNode } | null>(null)
  const w = useTween(PACES[pace], 0.01)
  const slope = (184 - w) / 31
  // Where this pace crosses 170 lb, or the right edge if it doesn't by then.
  const end = Math.min(80, 14 / slope)
  const p = c.plan.paces[pace]

  const stop = useCallback(() => {
    audio.current?.pause()
    scene.current?.listen(undefined)
    setPlaying(false)
  }, [scene])
  useEffect(() => () => { audio.current?.pause(); graph.current?.ctx.close() }, [])

  const hear = async () => {
    if (playing) return stop()
    try {
      if (!audio.current) {
        audio.current = new Audio(c.voice)
        audio.current.onended = stop
        const ctx = new AudioContext()
        const an = ctx.createAnalyser()
        an.fftSize = 512
        ctx.createMediaElementSource(audio.current).connect(an)
        an.connect(ctx.destination)
        graph.current = { ctx, an }
      }
      const { ctx, an } = graph.current!
      await ctx.resume()
      audio.current.currentTime = 0
      await audio.current.play()
      setPlaying(true)
      const buf = new Uint8Array(an.fftSize)
      let level = 0
      scene.current?.listen(() => {
        an.getByteTimeDomainData(buf)
        let sum = 0
        for (const v of buf) sum += ((v - 128) / 128) ** 2
        level += (Math.min(1, Math.sqrt(sum / buf.length) * 5) - level) * 0.25
        return level
      })
    } catch { stop() }
  }

  return (
    <section className="plan" id="plan">
      <div className="wide-head">
        <h2>{c.plan.h2}</h2>
        <p className="lead">{c.plan.p}</p>
      </div>
      <div className="line" role="img" aria-label={`${c.plan.chart}. ${c.plan.start}. ${PACES[pace]} ${c.plan.unit}. ${c.plan.goal}. ${p.h}.`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path className="goal" d={pace === 'on' ? `M${X(31)} ${Y(w)}L100 100` : 'M0 0L100 100'} />
          <path className="past" d={`M0 0L${X(31)} ${Y(w)}`} />
          {pace !== 'on' && <path className="off" d={`M${X(31)} ${Y(w)}L${X(end)} ${Y(184 - slope * end)}`} />}
        </svg>
        <span className="lbl from">{c.plan.start}</span>
        <span className="lbl to">{c.plan.goal}</span>
        <i className="dot" style={{ left: '100%', top: '100%' }} />
        {pace !== 'on' && <i className="dot off" style={{ left: `${X(end)}%`, top: `${Y(184 - slope * end)}%` }} />}
        <div className="solo" ref={host} style={{ left: `${X(31)}%`, top: `${Y(w)}%` }}>
          <canvas ref={canvas} />
          <div className="orb" data-orb><p className="orb-n"><b>{w.toLocaleString(c.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b><span>{c.plan.unit}</span></p></div>
        </div>
      </div>
      <div className="paces">
        <div className="tabs" role="group" aria-label={c.plan.pick}>
          {(Object.keys(PACES) as PaceKey[]).map((k) => (
            <button key={k} type="button" aria-pressed={k === pace} onClick={() => { stop(); setPace(k) }}>{c.plan.paces[k].tab}</button>
          ))}
        </div>
        <div className="pace" aria-live="polite">
          <div>
            <h3>{p.h}</h3>
            <p>{p.p}</p>
          </div>
          {p.offer && <div className="offer"><strong>{p.offer}</strong><span>{p.offerNote}</span><em>{c.plan.coachPick}</em></div>}
        </div>
        {pace === 'behind' && (
          <div className="hear">
            <button type="button" className="solid" onClick={hear}>
              <svg viewBox="0 0 20 20" aria-hidden="true">{playing ? <path d="M5 4h10v12H5z" /> : <path d="M6 3.5v13l10.5-6.5z" />}</svg>
              {playing ? c.plan.stop : c.plan.hear}
            </button>
            <p>{c.plan.quote}</p>
          </div>
        )}
      </div>
    </section>
  )
}

const SCAN = [135.5, 36.8, 7.5]
function Scan({ c }: { c: Copy }) {
  const names = [c.scan.lean, c.scan.fat, c.scan.bone]
  const n = (v: number) => v.toLocaleString(c.locale, { minimumFractionDigits: 1 })
  return (
    <section className="scan">
      <div>
        <h2>{c.scan.h2}</h2>
        <p className="lead">{c.scan.p}</p>
      </div>
      <figure>
        <figcaption>{c.scan.label}</figcaption>
        <div className="bar">
          {SCAN.map((v, i) => <div key={v} className={`s${i}`} style={{ flexGrow: v }}>{i < 2 && <><b>{n(v)}</b><span>{names[i]}</span></>}</div>)}
        </div>
        <p className="fine">{c.scan.bone}: {n(SCAN[2])} lb</p>
      </figure>
    </section>
  )
}

const END: OrbState = { lit: 1, hem: 0.47, energy: 1.15, voice: 0.2, swirl: 0, fill: NOTHING, was: NOTHING }
function End({ c }: { c: Copy }) {
  const { host, canvas } = useOrb(END, 1)
  return (
    <section className="end" ref={host}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="orb" data-orb />
      <div className="end-in">
        <h2>{c.end.h2}</h2>
        <Badge c={c} />
        <a className="plain" href="mailto:hello@clarendon.dev?subject=Borea">{c.end.contact}</a>
      </div>
    </section>
  )
}

export default function BoreaSite({ c }: { c: Copy }) {
  const lang = c.locale === 'fr-CA' ? 'fr' : 'en'
  return (
    <div className="bo" lang={c.htmlLang}>
      <nav className="top" aria-label={c.nav.menu}>
        <a className="mark" href="#"><img src="/icons/borea.png" alt="" width={36} height={36} />Borea</a>
        <div>
          <a href="#coach">{c.nav.coach}</a>
          <a href="#photos">{c.nav.photos}</a>
          <a href="#day">{c.nav.day}</a>
          <a href="#health">{c.nav.health}</a>
          <a href="#pricing">{c.nav.pricing}</a>
          <a href="#plan">{c.nav.plan}</a>
          <a className="lang" href={c.otherLang.href} hrefLang={c.otherLang.hreflang} lang={c.otherLang.hreflang} aria-label={c.otherLang.name}>{c.otherLang.label}</a>
        </div>
      </nav>

      {/* Strongest feature first. The plan is kept for last on purpose: the page ends on
          your own finish date and the coach's voice, then the download. */}
      <main>
        <Hero c={c} />
        <Coach c={c} />
        <Photos c={c} />
        <Day c={c} />
        <Health c={c} />
        <Scan c={c} />

        <section className="duo">
          <div className="wide-head">
            <h2>{c.duo.h2}</h2>
            <p className="lead">{c.duo.p}</p>
          </div>
          <div className="devices">
            <img className="open" src={`/borea/v2/duo-coach-${lang}.webp`} alt={c.duo.alt} width={1600} height={1126} loading="lazy" />
            <img className="ph" src={`/borea/v2/phone-today-${lang}.webp`} alt={c.duo.todayAlt} width={620} height={1348} loading="lazy" />
            <img className="ph" src={`/borea/v2/phone-month-${lang}.webp`} alt={c.duo.monthAlt} width={620} height={1347} loading="lazy" />
          </div>
        </section>

        <section className="more">
          <h2>{c.more.h2}</h2>
          <dl>{c.more.items.map((m) => <div key={m.h}><dt>{m.h}</dt><dd>{m.p}</dd></div>)}</dl>
        </section>

        <section className="privacy">
          <h2>{c.privacy.h2}</h2>
          <div>
            {c.privacy.p.map((t) => <p key={t}>{t}</p>)}
            <a href={PRIVACY_URL}>{c.privacy.cta}</a>
          </div>
        </section>

        <section className="pricing" id="pricing">
          <div>
            <h2>{c.pricing.h2}</h2>
            <p className="lead">{c.pricing.p}</p>
          </div>
          <div className="prices">
            <p><span>{c.pricing.year}</span><b>{c.pricing.yearAmt}</b><span>{c.pricing.yearPer}</span></p>
            <p><span>{c.pricing.month}</span><b>{c.pricing.monthAmt}</b><span>{c.pricing.monthPer}</span></p>
            <p className="fine">{c.pricing.terms}</p>
          </div>
        </section>

        <section className="faq" id="faq">
          <h2>{c.faq.h2}</h2>
          <div>{c.faq.items.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div>
        </section>

        <Plan c={c} />

        <End c={c} />
      </main>

      <footer>
        <p><span>© 2026 <a href="https://clarendon.dev">Clarendon Labs LLC</a>, Chicago</span></p>
        <p><a href={PRIVACY_URL}>{c.foot.privacy}</a><a href={TERMS_URL}>{c.foot.terms}</a><a href="/support">{c.foot.support}</a></p>
        <nav aria-label={c.foot.follow}>{SOCIAL.map((s) => <a key={s.name} href={s.url}>{s.name}</a>)}</nav>
      </footer>
    </div>
  )
}
