import { useId, useLayoutEffect, useRef, useState } from 'react'
import { clockTime } from '../lib/format'
import { clock, player, pulse, useDuration, useSecond, watchClock } from '../state/player'
import { useCalm } from './hooks'

export function Scrubber() {
  const box = useRef<HTMLDivElement>(null)
  const wave = useId()
  const [aim, setAim] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const second = useSecond()
  const duration = useDuration()
  const calm = useCalm()
  const preview = dragging ? aim : null
  const at = (x: number) => {
    const r = box.current!.getBoundingClientRect()
    return Math.min(1, Math.max(0, (x - r.left) / r.width))
  }

  useLayoutEffect(() => {
    const el = box.current!
    const draw = () => {
      const fraction = preview ?? (clock.duration ? clock.time / clock.duration : 0)
      el.style.setProperty('--played', `${Math.min(1, Math.max(0, fraction)) * 100}%`)
      el.style.setProperty('--energy', calm ? '0' : pulse.bass.toFixed(2))
    }
    draw()
    return watchClock(draw)
  }, [preview, calm])

  const shown = preview === null ? second : Math.floor(preview * duration)
  return (
    <div className="timeline">
      <span>{clockTime(shown)}</span>
      <div
        ref={box} className="scrubber" role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0}
        aria-valuemax={Math.round(duration)} aria-valuenow={shown}
        aria-valuetext={`${clockTime(shown)} of ${clockTime(duration)}`}
        onKeyDown={(e) => {
          // Shift with an arrow changes track, here as everywhere.
          if (e.shiftKey) return
          const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -30, PageUp: 30 }[e.key]
          if (step) player.seek(clock.time + step)
          else if (e.key === 'Home') player.seek(0)
          else if (e.key === 'End') player.seek(duration)
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setDragging(true)
          setAim(at(e.clientX))
        }}
        onPointerMove={(e) => e.isPrimary && (dragging || e.pointerType === 'mouse') && setAim(at(e.clientX))}
        onPointerUp={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          if (duration) player.seek(at(e.clientX) * duration)
          setDragging(false)
          setAim(null)
        }}
        onLostPointerCapture={() => {
          setDragging(false)
          setAim(null)
        }}
        onPointerLeave={() => !dragging && setAim(null)}
      >
        <span className="wave-clip" aria-hidden="true">
          <svg width="100%" height="20">
            <defs>
              <pattern id={wave} width="16" height="20" patternUnits="userSpaceOnUse">
                <path d="M-8 10 Q-4 18 0 10 T8 10 T16 10 T24 10" fill="none" stroke="currentColor" strokeWidth="3.4" />
              </pattern>
            </defs>
            <rect width="100%" height="20" fill={`url(#${wave})`} />
          </svg>
        </span>
        <span className="playhead" />
        {aim !== null && duration > 0 && (
          <span className="aim" style={{ left: `clamp(22px, ${aim * 100}%, 100% - 22px)` }}>{clockTime(aim * duration)}</span>
        )}
      </div>
      <span>{clockTime(duration)}</span>
    </div>
  )
}
