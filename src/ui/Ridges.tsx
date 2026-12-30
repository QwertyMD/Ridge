import { useEffect, useRef } from 'react'
import { orbit } from '../gl/orbit'
import { pulse, usePlayer } from '../state/player'
import { currentPalette, useRoom } from '../state/room'
import { useCalm } from './hooks'

/** A bundle of curves passing behind the record. The album palette supplies the colour. */
export function Ridges({ room, visualizer }: { room: boolean; visualizer: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const calm = useCalm()
  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!ctx) return
    let w = 0, h = 0, frame = 0, last = 0
    let time = 0, strength = 0, high = 0, lift = 0, aim = 0
    let visible = false
    const paint = () => {
      ctx.clearRect(0, 0, w, h)
      if (visualizer) {
        orbit(ctx, w, h, time, strength, high, lift, currentPalette())
        return
      }
      ctx.lineWidth = .9
      ctx.strokeStyle = currentPalette().accent
      const drift = Math.sin(time * .6)
      const crest = .3 + .08 * drift + .09 * strength
      for (let i = 0; i < 36; i++) {
        const t = i / 35
        const a = time + t * 3.4
        const height = (.16 + strength * .16) * Math.sin(a)
        const bend = Math.cos(a * .8 + t) * .08
        // Mirror the handles across each join so even a strong pulse leaves one flowing curve.
        const trough = .6 + .16 * t + bend + lift
        const slope = crest - .23 * t - height * .6
        const end = .46 + .14 * t + height
        const rise = .32 - .4 * t + bend
        ctx.globalAlpha = .24 + .6 * Math.sin(t * Math.PI)
        ctx.beginPath()
        ctx.moveTo(-w * .05, h * (.42 + .38 * t + height))
        ctx.bezierCurveTo(
          w * .12, h * (.05 + t * .4 + bend), w * .23, h * (trough + slope),
          w * .34, h * trough,
        )
        ctx.bezierCurveTo(
          w * .45, h * (trough - slope), w * .54, h * (end - rise),
          w * .67, h * end,
        )
        ctx.bezierCurveTo(
          w * .8, h * (end + rise), w * .91, h * (.12 + .86 * t - lift),
          w * 1.06, h * (.42 + bend + .18 * t - height),
        )
        ctx.stroke()
      }
    }
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      if (now - last < 1000 / 30) return
      const dt = Math.min(.08, (now - last) / 1000)
      last = now
      const { playing, loading } = usePlayer.getState()
      const live = playing && !loading
      if (visualizer && !live && strength < .001 && high < .001 && Math.abs(aim - lift) < .001) return
      strength += ((live ? pulse.bass : 0) - strength) * .28
      high += ((live ? pulse.bright * pulse.loud : 0) - high) * .23
      lift += (aim - lift) * .1
      time += dt * (live ? .74 + strength * .9 : visualizer ? 0 : .24)
      paint()
    }
    const resize = new ResizeObserver(() => {
      const ratio = Math.min(devicePixelRatio, 1.5)
      w = el.clientWidth
      h = el.clientHeight
      el.width = Math.round(w * ratio)
      el.height = Math.round(h * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      paint()
    })
    resize.observe(el)
    const unsubscribe = useRoom.subscribe(paint)
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      cancelAnimationFrame(frame)
      if (visible && !calm) frame = requestAnimationFrame(loop)
    })
    observer.observe(el)
    const point = (e: PointerEvent) => {
      if (visible && e.pointerType === 'mouse') aim = (e.clientY / innerHeight - .5) * .29
    }
    if (!calm) addEventListener('pointermove', point)
    return () => {
      cancelAnimationFrame(frame)
      unsubscribe()
      observer.disconnect()
      resize.disconnect()
      removeEventListener('pointermove', point)
    }
  }, [calm, visualizer])

  return <div className="ridges" data-orbit={visualizer || undefined} data-expanded={room || undefined} aria-hidden="true"><canvas ref={canvas} /></div>
}
