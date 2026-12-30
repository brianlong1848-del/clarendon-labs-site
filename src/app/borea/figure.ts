// A body drawn as rings of light, for the progress photo section. It is a drawing
// on purpose: Borea has no customer photos to show, and an invented one would be a
// false before and after. `lean` runs from 0 (the first photo) to 1 (the last).
//
// Units: 0 is the shoulder line and 1 the hips, the two places the app lines photos
// up by (borea-ios, PhotoAligner.swift), so aligned photos share them exactly.

type Key = [y: number, then: number, now: number]
// Half width, half depth and how far the front pushes out, down the trunk.
const WIDE: Key[] = [[-0.36, 0.112, 0.104], [-0.2, 0.112, 0.105], [-0.1, 0.17, 0.158], [0, 0.34, 0.33], [0.12, 0.405, 0.392], [0.3, 0.404, 0.378], [0.5, 0.396, 0.33], [0.68, 0.41, 0.302], [0.84, 0.428, 0.322], [1, 0.425, 0.366], [1.1, 0.41, 0.365]]
const DEEP: Key[] = [[-0.36, 0.11, 0.105], [-0.1, 0.13, 0.125], [0.1, 0.2, 0.185], [0.3, 0.25, 0.22], [0.5, 0.26, 0.19], [0.7, 0.29, 0.175], [0.86, 0.28, 0.18], [1, 0.25, 0.2], [1.1, 0.23, 0.19]]

function at(keys: Key[], y: number, lean: number) {
  let i = 0
  while (i < keys.length - 2 && y > keys[i + 1][0]) i++
  const v = (k: Key) => k[1] + (k[2] - k[1]) * lean
  const p0 = keys[Math.max(0, i - 1)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(keys.length - 1, i + 2)]
  const t = Math.min(1, Math.max(0, (y - p1[0]) / (p2[0] - p1[0])))
  const m1 = ((v(p2) - v(p0)) / (p2[0] - p0[0])) * (p2[0] - p1[0])
  const m2 = ((v(p3) - v(p1)) / (p3[0] - p1[0])) * (p2[0] - p1[0])
  const t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * v(p1) + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * v(p2) + (t3 - t2) * m2
}

type Ring = [x: number, y: number, rx: number, rz: number, tilt: number]
const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** Outer edge of a leg, from the hip down. */
const leg = (y: number, lean: number) => {
  const k = Math.max(0, (y - 1) / 1.5)
  return { x: 0.2 + 0.03 * k, r: mix(mix(0.212, 0.172, lean), 0.108, Math.min(1, k * 1.2) ** 0.9) + 0.012 * Math.sin(k * 8) }
}

function build(lean: number, gap: number): Ring[] {
  const rings: Ring[] = []
  for (let y = 2.5; y > 1; y -= gap) {
    const { x, r } = leg(y, lean)
    rings.push([-x, y, r, r, 0], [x, y, r, r, 0])
  }
  // Arms hang a little away from the body, so the waist can be seen. They start
  // inside the shoulder and are drawn first, so the trunk covers the join.
  for (let i = 0, n = Math.round(1.42 / gap); i <= n; i++) {
    const k = 1 - i / n
    const x = 0.385 + 0.1 * Math.min(1, k * 5) ** 0.7 + 0.19 * k, y = 0 + 1.4 * k
    const bump = 0.02 * Math.exp(-(((k - 0.12) / 0.09) ** 2)) + 0.012 * Math.exp(-(((k - 0.56) / 0.12) ** 2)) + 0.012 * Math.exp(-(((k - 0.93) / 0.05) ** 2))
    const tip = Math.min(1, Math.sqrt((1 - k) * 14 + 0.05), Math.sqrt(k * 9 + 0.12))
    const r = (mix(mix(0.112, 0.1, lean), 0.044, k ** 0.9) + bump) * tip
    rings.push([-x, y, r, r, 0.14], [x, y, r, r, -0.14])
  }
  for (let y = 1.09; y > -0.4; y -= gap) rings.push([0, y, at(WIDE, y, lean), at(DEEP, y, lean), 0])
  for (let y = -0.28; y > -0.8; y -= gap) {
    const k = (y + 0.53) / 0.25
    if (Math.abs(k) >= 1) continue
    const s = Math.sqrt(1 - k * k) * (k > 0 ? 1 - 0.2 * k : 1)
    rings.push([0, y, mix(0.172, 0.164, lean) * s, 0.2 * s, 0])
  }
  return rings
}

/** The outline of the trunk and legs at `lean`, to lay the first photo over the latest. */
export function drawOutline(g: CanvasRenderingContext2D, unit: number, lean: number) {
  for (const side of [-1, 1]) {
    g.beginPath()
    for (let y = 0.34; y < 2.5; y += 0.04) {
      const l = leg(y, lean)
      const trunk = at(WIDE, Math.min(y, 1.1), lean), thigh = l.x + l.r
      const x = side * (y < 1 ? trunk : mix(trunk, thigh, Math.min(1, (y - 1) / 0.12)))
      if (y < 0.36) g.moveTo(x * unit, y * unit); else g.lineTo(x * unit, y * unit)
    }
    g.stroke()
  }
}

const cache = new Map<string, Ring[]>()
function ringsFor(lean: number, gap: number) {
  const q = Math.round(lean * 60) / 60
  const key = `${q}|${gap}`
  let r = cache.get(key)
  if (!r) cache.set(key, (r = build(q, gap)))
  return r
}

// The orb's own curtain: green low, teal, then violet.
const RAMP = [[31, 214, 124], [34, 160, 196], [138, 92, 236]]
function hue(k: number) {
  const s = Math.min(1.999, Math.max(0, k * 2)), i = Math.floor(s), f = s - i
  return RAMP[i].map((v, n) => Math.round(v + (RAMP[i + 1][n] - v) * f)).join(',')
}

/** Draws the figure with its shoulder line at 0,0 and `unit` pixels from shoulders to hips. */
export function drawFigure(g: CanvasRenderingContext2D, unit: number, lean: number, time: number, gap: number) {
  g.lineCap = 'round'
  for (const [x, y, rx, rz, tilt] of ringsFor(lean, gap)) {
    const k = 1 - (y + 0.8) / 3.2
    const c = hue(k)
    // A slow wave of light climbs the body.
    const wave = time < 0 ? 0.35 : Math.max(0, Math.cos(y * 2.3 + time * 1.5)) ** 6
    const px = x * unit, py = y * unit, a = rx * unit, b = rz * unit * 0.25
    g.beginPath()
    g.ellipse(px, py, a, b, tilt, 0, Math.PI * 2)
    g.fillStyle = `rgba(${c},0.055)`
    g.fill()
    g.fillStyle = 'rgba(8,14,28,0.5)'
    g.fill()
    g.beginPath()
    g.ellipse(px, py, a, b, tilt, 0, Math.PI)
    const edge = g.createLinearGradient(px - a, 0, px + a, 0)
    const lit = 0.5 + 0.4 * wave
    edge.addColorStop(0, `rgba(${c},${Math.min(1, lit + 0.4)})`)
    edge.addColorStop(0.3, `rgba(${c},${lit * 0.62})`)
    edge.addColorStop(0.7, `rgba(${c},${lit * 0.5})`)
    edge.addColorStop(1, `rgba(${c},${Math.min(1, lit + 0.3)})`)
    g.strokeStyle = edge
    g.lineWidth = Math.max(0.7, unit * gap * 0.3)
    g.stroke()
  }
}
