'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Copy } from './copy'
import { calm, useTween } from './use-orb'

// A weigh-in's way from a scale to Borea. The app watches Health for new weights
// (borea-ios, HealthKitManager.startObserving), so nobody types this number.
// The scale's own app has to save to Apple Health: the copy says so.

const W = 178.4

export function WeighIn({ c }: { c: Copy }) {
  // 0 waiting, 1 on the scale, 2 in Health, 3 in Borea.
  const [at, setAt] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const x = c.health.weigh
  const n = (v: number) => v.toLocaleString(c.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const onScale = useTween(at > 0 ? W : 0, 0.1)

  const play = useCallback(() => {
    timers.current.forEach(clearTimeout)
    if (calm()) return setAt(3)
    setAt(0)
    timers.current = [250, 2000, 3600].map((ms, i) => setTimeout(() => setAt(i + 1), ms))
  }, [])
  useEffect(() => {
    const held = timers
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      play()
    }, { threshold: 0.6 })
    if (box.current) io.observe(box.current)
    return () => { io.disconnect(); held.current.forEach(clearTimeout) }
  }, [play])

  return (
    <div className="weigh" ref={box} data-at={at}>
      <h3>{x.h}</h3>
      <ol>
        <li>
          <div className="spot"><button type="button" className="scale" onClick={play} aria-label={x.again}><b>{n(at > 0 ? onScale : 0)}</b></button></div>
          <strong>{x.steps[0].h}</strong><p>{x.steps[0].p}</p>
        </li>
        <li>
          <div className="spot"><div className="entry" aria-hidden="true"><span>{x.weight}</span><b>{at > 1 ? `${n(W)}\u00a0lb` : '–'}</b></div></div>
          <strong>{x.steps[1].h}</strong><p>{x.steps[1].p}</p>
        </li>
        <li>
          <div className="spot"><div className="drop" aria-hidden="true"><b>{at > 2 ? n(W) : '–'}</b><span>lb</span></div></div>
          <strong>{x.steps[2].h}</strong><p>{x.steps[2].p}</p>
        </li>
      </ol>
    </div>
  )
}
