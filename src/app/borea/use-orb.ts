import { useEffect, useRef, useState } from 'react'
import { createScene, type OrbScene, type OrbState } from './orb'

export const NOTHING: [number, number, number] = [0, 0, 0]
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function useOrb(first: OrbState, maxQ?: number) {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<OrbScene | null>(null)
  const start = useRef(first)
  useEffect(() => {
    if (!host.current || !canvas.current) return
    scene.current = createScene(host.current, canvas.current, start.current, maxQ)
    return () => { scene.current?.destroy(); scene.current = null }
  }, [maxQ])
  return { host, canvas, scene }
}

/** Follows a number with the same easing the orb uses. */
export function useTween(value: number, round = 1) {
  const [shown, setShown] = useState(value)
  const at = useRef(value)
  useEffect(() => {
    const from = at.current
    if (from === value) return
    if (calm()) { at.current = value; setShown(value); return }
    const t0 = performance.now()
    let id = requestAnimationFrame(function f(now) {
      const k = Math.min(1, Math.max(0, (now - t0) / 800))
      at.current = Math.round((from + (value - from) * (1 - (1 - k) ** 4)) / round) * round
      setShown(at.current)
      if (k < 1) id = requestAnimationFrame(f)
      else { at.current = value; setShown(value) }
    })
    return () => cancelAnimationFrame(id)
  }, [value, round])
  return shown
}
