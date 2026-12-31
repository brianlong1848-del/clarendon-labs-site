'use client'

import { useEffect, useRef, useState } from 'react'
import type { Copy } from './copy'
import { drawFigure, drawOutline } from './figure'
import { calm } from './use-orb'

// Five photos that don't match, lined up by the page's scroll, then played as the
// app's clip and compared with its divider. Everything is one canvas; the divider
// is a real range input laid over it, so it works by touch, mouse and keyboard.

// The example plan from start to goal. Each photo as taken: zoom, tilt, and how far off.
const SHOTS = [
  { m: 10, d: 28, lb: 184, zoom: 1.22, tilt: 0.1, x: 0.1, y: 0.05, at: [-0.29, -0.23, -0.15] },
  { m: 11, d: 19, lb: 179.8, zoom: 0.78, tilt: -0.07, x: -0.13, y: 0.1, at: [0.02, -0.27, 0.07] },
  { m: 0, d: 9, lb: 176.2, zoom: 1.08, tilt: -0.12, x: 0.12, y: -0.03, at: [0.31, -0.17, 0.17] },
  { m: 0, d: 30, lb: 172.9, zoom: 0.86, tilt: 0.09, x: -0.1, y: 0.02, at: [-0.19, 0.23, 0.1] },
  { m: 1, d: 16, lb: 170, zoom: 1.15, tilt: 0.05, x: -0.06, y: 0.06, at: [0.17, 0.25, -0.09] },
]
const leanAt = (lb: number) => (184 - lb) / 14
const HOLD = 0.55, MOVE = 0.45, CLIP = SHOTS.length * HOLD + (SHOTS.length - 1) * MOVE

const mix = (a: number, b: number, k: number) => a + (b - a) * k
const ease = (k: number) => { const x = Math.min(1, Math.max(0, k)); return x * x * (3 - 2 * x) }

type Mode = 'clip' | 'compare'

export function Photos({ c }: { c: Copy }) {
  const [mode, setMode] = useState<Mode>('clip')
  const [ready, setReady] = useState(false)
  const [split, setSplit] = useState(50)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const steps = useRef<HTMLDivElement>(null)
  // What the drawing loop reads. State above is only what the page's own controls show.
  const live = useRef({ mode: 'clip' as Mode, split: 0.5, clip: -1, sweep: -1, played: false, draw: () => {} })

  const show = (m: Mode) => {
    const s = live.current
    s.mode = m
    s.clip = m === 'clip' && !calm() ? performance.now() : -1
    s.sweep = m === 'compare' && !calm() ? performance.now() : -1
    s.split = 0.5
    setSplit(50)
    setMode(m)
    s.draw()
  }

  useEffect(() => {
    const el = canvas.current, box = stage.current, text = steps.current, s = live.current
    const g = el?.getContext('2d')
    if (!el || !box || !text || !g) return
    const quiet = calm()
    const day = new Intl.DateTimeFormat(c.locale, { month: 'short', day: 'numeric' })
    const dates = SHOTS.map((p) => day.format(new Date(2026, p.m, p.d)))
    const pounds = (v: number) => `${v.toLocaleString(c.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}\u00a0lb`
    let raf = 0, seen = false, p = -1, isReady = false, W = 0, H = 0, inner = 0, q = 1

    const size = () => {
      W = el.clientWidth; H = el.clientHeight; inner = box.clientWidth
      q = Math.min(2, devicePixelRatio || 1)
      el.width = Math.round(W * q); el.height = Math.round(H * q)
      box.style.setProperty('--ph', `${Math.min(H * 0.9, inner * 1.22)}px`)
      s.draw()
    }
    /** 0 scattered, 1 lined up, 2 one photo. It follows the text going by. */
    const target = () => {
      const line = innerHeight * (innerWidth < 900 ? 0.78 : 0.6)
      const top = [...text.children].map((e) => e.getBoundingClientRect().top)
      if (top[1] > line) return 1 - Math.min(1, (top[1] - line) / (innerHeight * 0.32))
      return 2 - Math.min(1, Math.max(0, (top[2] - line) / (innerHeight * 0.32)))
    }

    const stamp = (x: number, y: number, h: number, date: string, lb: string, right: boolean, alpha: number) => {
      if (alpha <= 0) return
      const small = Math.max(10, h * 0.028), big = Math.max(13, h * 0.047), pad = h * 0.02
      g.globalAlpha = alpha
      g.font = `500 ${small}px -apple-system, "SF Pro Text", Inter, "Segoe UI", sans-serif`
      const a = g.measureText(date).width
      g.font = `400 ${big}px "Borea Fraunces", Georgia, serif`
      const w = Math.max(a, g.measureText(lb).width) + pad * 2.4, hh = small + big + pad * 2.1
      const lx = right ? x - w : x
      g.fillStyle = 'rgba(3,7,16,0.66)'
      g.beginPath(); g.roundRect(lx, y - hh, w, hh, h * 0.022); g.fill()
      g.fillStyle = '#fff'
      g.textAlign = right ? 'right' : 'left'
      const tx = right ? x - pad * 1.2 : x + pad * 1.2
      g.fillText(lb, tx, y - pad * 1.05)
      g.font = `500 ${small}px -apple-system, "SF Pro Text", Inter, "Segoe UI", sans-serif`
      g.fillStyle = 'rgba(230,238,247,0.86)'
      g.fillText(date, tx, y - pad * 1.05 - big * 1.02)
      g.globalAlpha = 1
    }

    const room = (h: number, i: number) => {
      const w = h * 0.75
      const wall = g.createLinearGradient(0, -h / 2, 0, h / 2)
      wall.addColorStop(0, ['#101a30', '#0d1c2c', '#141932', '#0f1d2e', '#101a30'][i])
      wall.addColorStop(0.78, '#0a1120'); wall.addColorStop(1, '#070c18')
      g.fillStyle = wall
      g.fillRect(-w / 2, -h / 2, w, h)
      const halo = g.createRadialGradient(0, -h * 0.05, 0, 0, -h * 0.05, h * 0.55)
      halo.addColorStop(0, 'rgba(44,150,160,0.20)'); halo.addColorStop(1, 'rgba(44,150,160,0)')
      g.fillStyle = halo
      g.fillRect(-w / 2, -h / 2, w, h)
    }
    // The app's canvas: shoulders 30% down, and 30% from there to the hips.
    const body = (h: number, lean: number, t: number, gap: number) => {
      g.save(); g.translate(0, -h * 0.2); drawFigure(g, h * 0.3, lean, t, gap); g.restore()
    }

    // The first photo's outline, dashed over the later ones, so the change has an edge.
    const ghost = (h: number, alpha: number) => {
      g.save()
      g.translate(0, -h * 0.2)
      g.globalAlpha = Math.min(0.8, alpha * 0.8)
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.setLineDash([5, 6]); g.lineCap = 'butt'
      drawOutline(g, h * 0.3, 0)
      g.restore()
    }

    const paint = (now: number) => {
      const t = quiet ? -1 : now / 1000
      g.setTransform(q, 0, 0, q, 0, 0)
      g.clearRect(0, 0, W, H)
      const big = Math.min(H * 0.9, inner * 1.22)
      const cx = W / 2, cy = H / 2
      const line = ease(p), join = ease(p - 1)

      if (p < 1.985) {
        // Lined up, each photo narrows to the body, so all five can be compared at once.
        const strip = Math.min(inner, 760) * 0.94 / SHOTS.length
        const h0 = big * 0.47, h1 = Math.min(big * 0.8, strip * 3.5)
        SHOTS.forEach((shot, i) => {
          const h = mix(mix(h0, h1, line), big, join)
          const w = mix(mix(h0 * 0.75, strip - 6, line), big * 0.75, join)
          const rowX = (i - 2) * strip
          const drift = quiet ? 0 : Math.sin(now / 1700 + i * 1.9) * 5 * (1 - line)
          const x = cx + mix(mix(shot.at[0] * inner, rowX, line), 0, join)
          const y = cy + mix(mix(shot.at[1] * H, 0, line), 0, join) + drift
          g.save()
          g.translate(x, y)
          g.rotate(mix(shot.at[2], 0, line))
          g.shadowColor = 'rgba(11,18,32,0.42)'; g.shadowBlur = inner < 860 ? 16 : 34; g.shadowOffsetY = inner < 860 ? 6 : 16
          g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, mix(16, 28, join))
          g.fillStyle = '#0a1120'; g.fill()
          g.shadowColor = 'transparent'
          g.clip()
          room(h, i)
          g.save()
          g.translate(mix(shot.x, 0, line) * h * 0.75, mix(shot.y, 0, line) * h)
          g.rotate(mix(shot.tilt, 0, line))
          const z = mix(shot.zoom, 1, line)
          g.scale(z, z)
          body(h, leanAt(shot.lb), t, 0.058)
          // What the app looks for: two shoulders and two hips.
          const mark = ease((p - 0.25) * 2.5) * (1 - ease((p - 1.35) * 4))
          if (mark > 0) {
            g.globalAlpha = mark
            g.strokeStyle = '#fff'; g.lineWidth = 1.6
            for (const [mx, my] of [[-0.37, 0.06], [0.37, 0.06], [-0.24, 1], [0.24, 1]]) {
              g.beginPath(); g.arc(mx * h * 0.3, h * (-0.2 + my * 0.3), 4.5 / z, 0, 7); g.stroke()
            }
            g.globalAlpha = 1
          }
          g.restore()
          g.restore()
          // In the row only a slice of each photo shows, so the stamp stays small and low.
          stamp(x - w / 2 + 6, y + h / 2 - 6, Math.min(h * 0.75, strip * 3), dates[i], pounds(shot.lb), false, ease((p - 0.55) * 3) * (1 - ease((p - 1.1) * 4)))
        })
        const rule = ease((p - 0.72) * 4) * (1 - ease((p - 1.15) * 5))
        if (rule > 0) {
          const h = mix(Math.min(big * 0.8, Math.min(inner, 760) * 0.94 / SHOTS.length * 3.5), big, join)
          g.globalAlpha = rule; g.strokeStyle = '#3BE38F'; g.lineWidth = 1.5
          for (const f of [-0.182, 0.1]) {
            const half = (inner / 2) * rule
            g.beginPath(); g.moveTo(cx - half, cy + f * h); g.lineTo(cx + half, cy + f * h); g.stroke()
          }
          g.globalAlpha = 1
        }
        return
      }

      // One photo: the clip, or two ends with the divider between them.
      const w = big * 0.75
      g.save()
      g.translate(cx, cy)
      g.shadowColor = 'rgba(11,18,32,0.42)'; g.shadowBlur = inner < 860 ? 18 : 44; g.shadowOffsetY = inner < 860 ? 6 : 20
      g.beginPath(); g.roundRect(-w / 2, -big / 2, w, big, 28)
      g.fillStyle = '#0a1120'; g.fill()
      g.shadowColor = 'transparent'
      g.clip()
      if (s.mode === 'clip') {
        const at = s.clip < 0 ? (s.played || quiet ? CLIP : 0) : (now - s.clip) / 1000
        const i = Math.min(SHOTS.length - 1, Math.floor(at / (HOLD + MOVE)))
        const k = i === SHOTS.length - 1 ? 0 : ease((at - i * (HOLD + MOVE) - HOLD) / MOVE)
        const lb = mix(SHOTS[i].lb, SHOTS[Math.min(i + 1, SHOTS.length - 1)].lb, k)
        room(big, 0)
        body(big, leanAt(lb), t, 0.036)
        ghost(big, leanAt(lb) * 1.4)
        stamp(-w / 2 + 16, big / 2 - 30, big, dates[k > 0.5 ? i + 1 : i], pounds(lb), false, 1)
        const n = SHOTS.length, gap = 5, seg = (w - 32 - gap * (n - 1)) / n
        for (let j = 0; j < n; j++) {
          const x = -w / 2 + 16 + j * (seg + gap)
          g.fillStyle = 'rgba(255,255,255,0.22)'
          g.beginPath(); g.roundRect(x, big / 2 - 17, seg, 3, 1.5); g.fill()
          const f = Math.min(1, Math.max(0, at / CLIP * n - j))
          if (f > 0) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x, big / 2 - 17, seg * f, 3, 1.5); g.fill() }
        }
        if (s.clip >= 0 && at > CLIP + 0.9) { s.clip = -1; s.played = true; s.mode = 'compare'; s.sweep = now; setMode('compare') }
      } else {
        // The divider comes in from the right edge and settles in the middle.
        const k = s.sweep < 0 ? 1 : (now - s.sweep) / 1300
        const cut = k >= 1 ? s.split : mix(0, s.split, 1 - (1 - Math.max(0, k)) ** 4)
        if (k >= 1) s.sweep = -1
        const x = -w / 2 + w * cut
        for (const side of [1, 0]) {
          g.save()
          g.beginPath(); g.rect(side ? x : -w / 2, -big / 2, side ? w / 2 - x : x + w / 2, big); g.clip()
          room(big, side ? 4 : 0)
          body(big, side, t, 0.036)
          if (side) ghost(big, 1)
          g.restore()
        }
        const last = SHOTS.length - 1
        stamp(-w / 2 + 14, big / 2 - 14, big, dates[0], pounds(SHOTS[0].lb), false, ease((cut - 0.2) * 9))
        stamp(w / 2 - 14, big / 2 - 14, big, dates[last], pounds(SHOTS[last].lb), true, ease((0.8 - cut) * 9))
        g.fillStyle = '#fff'
        g.fillRect(x - 1.5, -big / 2, 3, big)
        g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 8; g.shadowOffsetY = 2
        g.beginPath(); g.arc(x, 0, 22, 0, 7); g.fill()
        g.shadowColor = 'transparent'
        g.strokeStyle = '#0b1220'; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round'
        g.beginPath()
        for (const d of [-1, 1]) { g.moveTo(x + d * 5, -5); g.lineTo(x + d * 10, 0); g.lineTo(x + d * 5, 5) }
        g.stroke()
      }
      g.restore()
    }

    const loop = (now: number) => {
      raf = 0
      if (!seen || document.hidden) return
      const to = quiet ? Math.round(target()) : target()
      p = p < 0 || quiet ? to : Math.abs(to - p) < 0.002 ? to : p + (to - p) * 0.13
      const one = p >= 1.985
      if (one !== isReady) {
        isReady = one
        setReady(one)
        if (one && !s.played && !quiet) s.clip = now
        if (one && quiet && !s.played) { s.played = true; s.mode = 'compare'; setMode('compare') }
      }
      paint(now)
      if (!quiet) raf = requestAnimationFrame(loop)
    }
    s.draw = () => { if (!raf) raf = requestAnimationFrame(loop) }
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) s.draw() }, { rootMargin: '80px' })
    io.observe(box)
    const ro = new ResizeObserver(size)
    ro.observe(box)
    const again = () => s.draw()
    document.addEventListener('visibilitychange', again)
    if (quiet) addEventListener('scroll', again, { passive: true })
    document.fonts?.ready.then(again)
    return () => {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect()
      document.removeEventListener('visibilitychange', again)
      removeEventListener('scroll', again)
    }
  }, [c.locale])

  const x = c.photos
  return (
    <section className="photos" id="photos">
      <div className="wide-head">
        <h2>{x.h2}</h2>
        <p className="lead">{x.p}</p>
      </div>
      <div className="lineup">
        <div className="lineup-stage" ref={stage}>
          <canvas ref={canvas} role="img" aria-label={x.alt} />
          {ready && mode === 'compare' && (
            <input
              type="range" min={0} max={100} value={split} aria-label={x.drag}
              onChange={(e) => {
                const v = +e.target.value
                live.current.split = v / 100
                live.current.sweep = -1
                setSplit(v)
                live.current.draw()
              }}
            />
          )}
        </div>
        <div className="lineup-steps" ref={steps}>
          {x.steps.map((s, i) => (
            <article key={s.h} className="step">
              <h3>{s.h}</h3>
              <p>{s.p}</p>
              {i === 2 && (
                <>
                  <div className="tabs" role="group" aria-label={x.pick}>
                    <button type="button" aria-pressed={mode === 'clip'} onClick={() => show('clip')}>{x.clip}</button>
                    <button type="button" aria-pressed={mode === 'compare'} onClick={() => show('compare')}>{x.compare}</button>
                  </div>
                  <p className="fine">{x.note}</p>
                </>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
