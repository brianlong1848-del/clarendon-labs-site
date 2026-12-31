'use client'

import { useEffect, useRef, useState } from 'react'
import type { Copy } from './copy'
import type { OrbState } from './orb'
import { WeighIn } from './weigh'
import { NOTHING, calm, useOrb, useTween } from './use-orb'

// Apple Health, both ways. The rows are what the app reads and writes (borea-ios,
// HealthKitManager.readTypes and HealthNutrient). Both switches start off here
// because they start off in the app: food another app already sends would count twice.

const REST: OrbState = { lit: 1, hem: -0.1, energy: 1.1, voice: 0.2, swirl: 0, fill: NOTHING, was: NOTHING }
const IN = ['#1E8FD0', '#1FB877', '#1FB877', '#7F56D9', '#7F56D9']
const FOOD = ['#0B1220', '#1FB877', '#1E8FD0', '#7F56D9', '#5B6B82', '#2AA7C9']
// The example day's totals, and the same person's scan.
const SENT = [1720, 162, 138, 57, 2140, 72]

type Group = 'food' | 'fat'

function Sent({ value, on, unit, locale, digits = 0 }: { value: number; on: boolean; unit: string; locale: string; digits?: number }) {
  const v = useTween(on ? value : 0, digits ? 0.1 : 1)
  return <b>{on ? <>{v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}{unit === '%' && locale === 'en-US' ? '' : '\u00a0'}{unit}</> : '–'}</b>
}

const Switch = ({ on, ask, label, flip }: { on: boolean; ask: boolean; label: string; flip: () => void }) => (
  <button type="button" role="switch" aria-checked={on} className={`flip${ask ? ' ask' : ''}`} onClick={flip}>
    <span>{label}</span><i aria-hidden="true" />
  </button>
)

export function Health({ c }: { c: Copy }) {
  const [on, setOn] = useState<Record<Group, boolean>>({ food: false, fat: false })
  const { host, canvas, scene } = useOrb(REST)
  const wrap = useRef<HTMLDivElement>(null)
  const threads = useRef<HTMLCanvasElement>(null)
  const state = useRef({ food: 0, fat: 0, on, draw: () => {} })

  const flip = (k: Group) => {
    const next = { ...on, [k]: !on[k] }
    setOn(next)
    state.current.on = next
    state.current.draw()
    if (next[k] && !calm()) {
      scene.current?.set({ ...REST, energy: 1.75, voice: 1.4, swirl: 0.5 }, 350)
      setTimeout(() => scene.current?.set(REST, 1600), 900)
    }
  }

  useEffect(() => {
    const el = threads.current, box = wrap.current, s = state.current
    const g = el?.getContext('2d')
    if (!el || !box || !g) return
    const quiet = calm()
    let raf = 0, seen = false, W = 0, H = 0, q = 1, last = 0
    type Thread = { p: number[]; stem: number; color: string; out: Group | 'hand' | null; n: number }
    let list: Thread[] = []

    const measure = () => {
      const b = box.getBoundingClientRect()
      W = b.width; H = b.height
      q = Math.min(2, devicePixelRatio || 1)
      el.width = Math.round(W * q); el.height = Math.round(H * q)
      const o = box.querySelector('[data-orb]')!.getBoundingClientRect()
      const ox = o.x - b.x + o.width / 2, oy = o.y - b.y + o.height / 2, r = o.width / 2
      list = [...box.querySelectorAll<HTMLElement>('[data-pt]')].map((e, n) => {
        const d = e.getBoundingClientRect()
        const x = d.x - b.x + d.width / 2, y = d.y - b.y + d.height / 2
        const out = (e.dataset.out as Group | 'hand') || null
        // Side by side on a wide screen, stacked on a phone.
        const wide = Math.abs(x - ox) > r * 1.2 && Math.abs(y - oy) < H * 0.45 && innerWidth >= 900
        const side = Math.sign(x - ox) || 1, down = Math.sign(y - oy) || 1
        if (wide) {
          const ex = ox + side * r * 0.94, ey = oy + Math.max(-0.5, Math.min(0.5, (y - oy) / H)) * r * 1.1
          const m = [x + (ex - x) * 0.55, y, x + (ex - x) * 0.45, ey]
          return { p: out ? [ex, ey, m[2], m[3], m[0], m[1], x, y] : [x, y, ...m, ex, ey], stem: 0, color: e.dataset.pt!, out, n }
        }
        // Down the margin beside the rows, never across the words, then round to the orb's side.
        const col = e.closest('.col')!.getBoundingClientRect()
        const edge = down < 0 ? col.bottom - b.y : col.top - b.y
        const lift = ((n % 6) - 2.5) * r * 0.07
        const ex = ox + side * r * 0.95, ey = oy + down * r * 0.25 + lift
        const bend = [x, edge, x, edge + (ey - edge) * 0.7, x, ey, ex, ey]
        return { p: out ? [ex, ey, x, ey, x, bend[3], x, edge] : bend, stem: edge - y, color: e.dataset.pt!, out, n }
      })
      s.draw()
    }
    const at = (p: number[], t: number) => {
      const u = 1 - t, a = u * u * u, b = 3 * u * u * t, cc = 3 * u * t * t, d = t * t * t
      return [a * p[0] + b * p[2] + cc * p[4] + d * p[6], a * p[1] + b * p[3] + cc * p[5] + d * p[7]]
    }
    // Along the whole thread: the curve, and the straight stem at its row's end if it has one.
    const along = ({ p, stem, out }: Thread, t: number) => {
      if (!stem) return at(p, t)
      const f = Math.abs(stem) / (Math.abs(stem) + Math.hypot(p[6] - p[0], p[7] - p[1]) * 1.15)
      if (out) return t < 1 - f ? at(p, t / (1 - f)) : [p[6], p[7] - stem * (t - 1 + f) / f]
      return t < f ? [p[0], p[1] - stem * (1 - t / f)] : at(p, (t - f) / (1 - f))
    }
    const loop = (now: number) => {
      raf = 0
      if (!seen || document.hidden) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      for (const k of ['food', 'fat'] as const) s[k] = quiet ? +s.on[k] : s[k] + (+s.on[k] - s[k]) * Math.min(1, dt * 4)
      g.setTransform(q, 0, 0, q, 0, 0)
      g.clearRect(0, 0, W, H)
      for (const th of list) {
        const { p, stem, color, out, n } = th
        const a = out === 'food' || out === 'fat' ? s[out] : 1
        g.strokeStyle = color
        g.lineWidth = 1.5
        g.globalAlpha = 0.12 + 0.26 * a
        g.setLineDash(a > 0.5 ? [] : [2, 6])
        g.beginPath()
        if (stem && !out) { g.moveTo(p[0], p[1] - stem); g.lineTo(p[0], p[1]) } else g.moveTo(p[0], p[1])
        g.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7])
        if (stem && out) g.lineTo(p[6], p[7] - stem)
        g.stroke()
        g.setLineDash([])
        if (a < 0.05 || quiet) continue
        // Beads of light with a short tail, a few to a thread, out of step with each other.
        g.fillStyle = color
        for (let b = 0; b < 3; b++) {
          const t = (now / 1000 * 0.2 + b / 3 + n * 0.137) % 1
          for (let k = 0; k < 9; k++) {
            const tt = t - k * 0.011
            if (tt < 0) break
            const [x, y] = along(th, tt)
            g.globalAlpha = a * (1 - k / 9) * Math.min(1, t * 9, (1 - t) * 9)
            g.beginPath(); g.arc(x, y, 3.6 - k * 0.3, 0, 7); g.fill()
          }
        }
      }
      g.globalAlpha = 1
      if (!quiet) raf = requestAnimationFrame(loop)
    }
    s.draw = () => { if (!raf) raf = requestAnimationFrame(loop) }
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) s.draw() })
    io.observe(box)
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    const again = () => s.draw()
    document.addEventListener('visibilitychange', again)
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', again) }
  }, [])

  const x = c.health
  const ask = !on.food && !on.fat
  return (
    <section className="health" id="health">
      <div className="wide-head">
        <h2>{x.h2}</h2>
        <p className="lead">{x.p}</p>
      </div>
      <WeighIn c={c} />
      <div className="flow" ref={wrap}>
        <canvas ref={threads} aria-hidden="true" />
        <div className="col in">
          <h3>{x.reads}</h3>
          <ul>{x.inRows.map((r, i) => <li key={r.n}><span>{r.n}</span><b>{r.v}</b><i data-pt={IN[i]} style={{ background: IN[i] }} /></li>)}</ul>
          <p className="fine">{x.setup}</p>
        </div>
        <div className="solo" ref={host}><canvas ref={canvas} aria-hidden="true" /><div className="orb" data-orb /></div>
        <div className="col out">
          <h3>{x.writes}</h3>
          <ul><li><i data-pt="#1E8FD0" data-out="hand" style={{ background: '#1E8FD0' }} /><span>{x.hand}</span><b>178{c.locale === 'fr-CA' ? ',' : '.'}4{'\u00a0'}lb</b></li></ul>
          <Switch on={on.food} ask={ask} label={x.sendFood} flip={() => flip('food')} />
          <ul className={on.food ? 'on' : 'off'}>
            {x.outRows.map((r, i) => <li key={r.n}><i data-pt={FOOD[i]} data-out="food" style={{ background: FOOD[i] }} /><span>{r.n}</span><Sent value={SENT[i]} on={on.food} unit={r.v} locale={c.locale} /></li>)}
          </ul>
          <Switch on={on.fat} ask={ask} label={x.sendFat} flip={() => flip('fat')} />
          <ul className={on.fat ? 'on' : 'off'}>
            <li><i data-pt="#7F56D9" data-out="fat" style={{ background: '#7F56D9' }} /><span>{x.fat}</span><Sent value={20.5} on={on.fat} unit="%" locale={c.locale} digits={1} /></li>
          </ul>
        </div>
      </div>
      <p className="fine">{x.note}</p>
    </section>
  )
}
