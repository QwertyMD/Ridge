import { useEffect, useRef, useState } from 'react'
import { orbitPose } from '../gl/orbit'
import { Groove } from '../gl/groove'
import { clockTime } from '../lib/format'
import { cut } from '../state/cut'
import { artOf } from '../state/files'
import { clock, player, pulse, useCurrent, usePlayer, watchClock } from '../state/player'
import { currentPalette, loadArt, useRoom } from '../state/room'
import { setVideoMount } from '../sources/youtube'
import sleeve from './sleeve.svg'
import { useCalm, useNarrow, type IdleArt } from './hooks'

const DOCK_TILT = 0.42
const ROOM_TILT = 0.92

/**
 * The record. One canvas lives behind the whole app: docked at the right edge while
 * browsing, brought to the middle in the listening room.
 */
export function Stage({ featured, room, panel, visualizer, idleArt }: {
  visualizer: boolean
  featured: boolean
  room: boolean
  /** Lyrics or the queue are open, so the record makes way. */
  panel: boolean
  idleArt: IdleArt
}) {
  const surface = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const groove = useRef<Groove | null>(null)
  const wakeUp = useRef<() => void>(() => undefined)
  const [flat, setFlat] = useState(false)
  const [hover, setHover] = useState<{ x: number; y: number; time: number } | null>(null)
  const turn = useRef({ tilt: 0, yaw: 0 })
  const placeAgain = useRef<() => void>(() => undefined)
  const track = useCurrent()
  const narrow = useNarrow()
  const calm = useCalm()
  const state = useRef({ calm, featured, hasTrack: false })
  state.current = { calm, featured, hasTrack: Boolean(track) }

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    let g: Groove
    try {
      g = groove.current = new Groove(el)
    } catch {
      setFlat(true)
      return
    }
    let frame = 0
    let last = 0
    let version = -1
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const { playing } = usePlayer.getState()
      const moving = g.draw(dt, {
        palette: currentPalette(),
        progress: clock.duration ? clock.time / clock.duration : 0,
        duration: state.current.hasTrack ? clock.duration : 0,
        playing,
        calm: state.current.calm,
        featured: state.current.featured,
        bass: pulse.bass,
      })
      const changed = version !== cut.version
      version = cut.version
      frame = moving || playing || changed ? requestAnimationFrame(loop) : 0
    }
    const wake = () => {
      if (frame) return
      last = performance.now()
      frame = requestAnimationFrame(loop)
    }
    wakeUp.current = wake
    // A paused seek changes the clock without recording new grooves.
    const offs = [usePlayer.subscribe(wake), useRoom.subscribe(wake), watchClock(wake)]
    // A saved cut may finish loading while playback is paused.
    const poll = setInterval(() => version !== cut.version && wake(), 400)
    const lost = (e: Event) => {
      e.preventDefault()
      setFlat(true)
    }
    el.addEventListener('webglcontextlost', lost)
    wake()
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(poll)
      offs.forEach((off) => off())
      el.removeEventListener('webglcontextlost', lost)
      groove.current = null
    }
  }, [])

  // Where the disc sits
  useEffect(() => {
    const place = () => {
      const g = groove.current
      if (!g) return
      const w = innerWidth
      const h = innerHeight
      if (featured && surface.current) {
        // The sleeve and its exposed vinyl scroll together. Measure both in canvas space.
        const disc = surface.current.getBoundingClientRect()
        const frame = canvas.current!.getBoundingClientRect()
        g.goal = {
          x: disc.left - frame.left + disc.width / 2, y: disc.top - frame.top + disc.height / 2,
          size: disc.width / 2, tilt: 0, yaw: 0,
        }
      } else if (visualizer) {
        g.goal = { ...orbitPose(w, h), yaw: turn.current.yaw }
      } else if (room) {
        const frame = 64
        const clear = h - 108
        const edge = Math.max(frame + 24, Math.min(h * .6, h - 296))
        g.goal = narrow
          ? panel
            ? { x: w / 2, y: h * 2, size: w * 0.4, tilt: 0.8, yaw: 0 }
            : { x: w / 2, y: (frame + edge) / 2, size: Math.min(w * 0.48, (edge - frame) * 0.58), tilt: 0.85, yaw: 0 }
          : panel
            ? { x: w * 0.72, y: clear * 0.54, size: Math.min(w * 0.26, clear * 0.62), tilt: ROOM_TILT, yaw: 0 }
            : { x: w * 0.58, y: clear * 0.5, size: Math.min(w * 0.33, clear * 0.57), tilt: ROOM_TILT, yaw: 0 }
        g.goal.tilt = Math.min(1.25, Math.max(0, g.goal.tilt + turn.current.tilt))
        g.goal.yaw += turn.current.yaw
      } else if (narrow) {
        g.goal = { x: w / 2, y: h + w * 0.5, size: w * 0.45, tilt: DOCK_TILT, yaw: 0 }
      } else {
        // The page leaves this much free at the right; see --dock in styles.css.
        const dock = Math.min(w * 0.34, 620)
        const free = Math.max(0, h - 108 - 94)
        const size = Math.min(dock * 0.46, free * 0.46)
        g.goal = { x: w - dock * 0.54, y: 94 + free * 0.45, size, tilt: DOCK_TILT, yaw: 0 }
      }
      wakeUp.current()
    }
    setHover(null)
    turn.current = { tilt: 0, yaw: 0 }
    place()
    placeAgain.current = place
    addEventListener('resize', place)
    const resize = new ResizeObserver(place)
    if (surface.current) resize.observe(surface.current)
    if (canvas.current) resize.observe(canvas.current)
    return () => {
      resize.disconnect()
      removeEventListener('resize', place)
    }
  }, [featured, room, narrow, panel, visualizer, calm])

  // Its label
  const art = (track ? artOf(track) : idleArt?.art) ?? sleeve
  const alt = track ? track.artAlt : idleArt?.alt
  useEffect(() => {
    let live = true
    loadArt(art, alt).catch(() => loadArt(sleeve)).then(
      (img) => {
        if (!live) return
        groove.current?.setLabel(img)
        wakeUp.current()
      },
      () => live && groove.current?.setLabel(null),
    )
    return () => {
      live = false
    }
  }, [art])

  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const timeAt = (x: number, y: number) => {
    if (flat || !track || !clock.duration || !canvas.current) return null
    const frame = canvas.current.getBoundingClientRect()
    const p = groove.current?.hit(x - frame.left, y - frame.top)
    return p === null || p === undefined ? null : p * clock.duration
  }

  return (
    <>
      <canvas ref={canvas} className="stage" data-featured={featured || undefined} hidden={flat} aria-hidden="true" />
      {(!narrow || room || featured) && (
        // The scrubber offers the same seeking to keyboards and screen readers.
        <div
          ref={surface}
          className="stage-touch"
          data-featured={featured || undefined}
          data-orbit={visualizer || undefined}
          data-panel={panel || undefined}
          data-room={room || undefined}
          data-seek={hover ? '' : undefined}
          aria-hidden="true"
          onPointerDown={(e) => {
            press.current = { x: e.clientX, y: e.clientY, moved: false }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const from = press.current
            if (from) {
              const dx = e.clientX - from.x
              const dy = e.clientY - from.y
              if (!from.moved && Math.hypot(dx, dy) < 6) return
              from.moved = true
              from.x = e.clientX
              from.y = e.clientY
              setHover(null)
              if (!room) return
              turn.current.yaw += dx * 0.006
              turn.current.tilt = Math.min(0.35, Math.max(-ROOM_TILT, turn.current.tilt + dy * -0.005))
              placeAgain.current()
              return
            }
            const time = e.pointerType === 'mouse' ? timeAt(e.clientX, e.clientY) : null
            setHover(time === null ? null : { x: e.clientX, y: e.clientY, time })
          }}
          onPointerUp={(e) => {
            const from = press.current
            press.current = null
            if (!from || from.moved) return
            const time = timeAt(e.clientX, e.clientY)
            if (time !== null) player.seek(time)
            wakeUp.current()
          }}
          onPointerLeave={() => setHover(null)}
          onPointerCancel={() => { press.current = null }}
        >
          {flat && <div className="vinyl"><img src={art} alt="" /></div>}
        </div>
      )}
      {hover && (
        <span className="needle-time" style={{ left: hover.x, top: hover.y }}>
          {clockTime(hover.time)}
        </span>
      )}
      {/* YouTube's player makes the sound. It must stay rendered, or browsers stop it. */}
      <div className="video" inert aria-hidden="true" ref={setVideoMount} />
    </>
  )
}
