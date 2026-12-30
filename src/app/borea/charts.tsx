import type { CSSProperties } from 'react'
import type { Copy } from './copy'

// Both charts are drawn from the example day's fortnight and month. Labels go on
// the points the answer talks about, not on every point.

const PROTEIN = [171, 184, 162, 190, 178, 149, 141, 183, 176, 168, 122, 138, 181, 186]

export function ProteinChart({ title, c }: { title: string; c: Copy }) {
  const W = 640, H = 230, w = W / PROTEIN.length
  const y = (v: number) => H - (v / 200) * H
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 -14 ${W} ${H + 42}`} role="img" aria-label={`${title}, ${c.coach.protein}: ${PROTEIN.join(', ')}. ${c.coach.target}.`}>
        <defs><linearGradient id="rise" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1FB877" /><stop offset="1" stopColor="#1FB877" stopOpacity=".16" /></linearGradient></defs>
        {PROTEIN.map((v, i) => {
          const x = i * w + 4, b = w - 8, low = [10, 11].includes(i)
          return (
            <g key={i} className="grow" style={{ '--i': i } as CSSProperties}>
              <rect x={x} y={y(v)} width={b} height={H - y(v)} fill="url(#rise)" opacity={v >= 180 ? 1 : 0.7} />
              <rect x={x} y={y(v)} width={b} height="3" fill={v >= 180 ? '#0A7349' : '#1FB877'} />
              {v < 180 && [0.2, 0.5, 0.8].map((f) => <path key={f} d={`M${x + b * f} ${y(180)}V${y(v) - 4}`} stroke="#0B1220" strokeOpacity={low ? 0.8 : 0.28} strokeWidth="1.2" />)}
              {low && <text x={x + b / 2} y={y(v) + 24} textAnchor="middle" className="n">{v}</text>}
              {[0, 10, 13].includes(i) && <text x={x + b / 2} y={H + 24} textAnchor="middle">{15 + i}</text>}
            </g>
          )
        })}
        <path d={`M0 ${y(180)}H${W}`} stroke="#0B1220" strokeWidth="1.5" />
        <text x="0" y={y(180) - 14} className="n">{c.coach.target}</text>
      </svg>
    </figure>
  )
}

// Daily readings with their water in them, around a steady line from 184.0 to 178.4.
const WOBBLE = [0, 0.9, 0.3, -0.5, -0.2, 0.4, 1.5, 1.1, 0.2, -0.6, -0.4, 0.1, 0.5, 1.8, 1.2, 0.3, -0.5, -0.7, 0.2, 0.6, -0.1, -0.5, 0.4, 1.3, 0.8, -0.2, -0.6, 1.0, 1.9, 1.1, 0.2, 0]

export function WeightChart({ title, c }: { title: string; c: Copy }) {
  const W = 640, H = 230
  const trend = (d: number) => 184 - (5.6 * d) / 31
  const x = (d: number) => 6 + (d / 31) * (W - 12)
  const y = (v: number) => ((186 - v) / 9) * H
  const n = (v: number) => v.toLocaleString(c.locale, { minimumFractionDigits: 1 })
  const daily = WOBBLE.map((o, d) => `${d ? 'L' : 'M'}${x(d).toFixed(1)} ${y(trend(d) + o).toFixed(1)}`).join('')
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 -14 ${W} ${H + 24}`} role="img" aria-label={`${title}: ${n(184)} – ${n(178.4)} ${c.coach.weight}.`}>
        <path className="draw" pathLength="1" d={daily} fill="none" stroke="#0B1220" strokeOpacity=".34" strokeWidth="1.6" strokeLinejoin="round" />
        <path className="draw late" pathLength="1" d={`M${x(0)} ${y(184)}L${x(31)} ${y(178.4)}`} stroke="#0A7349" strokeWidth="4" strokeLinecap="round" />
        <text x="6" y={y(184) + 30} className="n">{n(184)}</text>
        <text x={W - 6} y={y(178.4) + 34} textAnchor="end" className="n">{n(178.4)}</text>
      </svg>
    </figure>
  )
}
