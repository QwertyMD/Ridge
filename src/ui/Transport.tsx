import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { clockTime } from '../lib/format'
import { clock, player, useCurrent, useDuration, usePlayer, useSecond } from '../state/player'
import { useUi } from '../state/ui'
import { TrackArt } from './Art'
import { useListeningRoom } from './hooks'
import {
  Collapse, Expand, Lyrics, Muted, Next, Pause, Play, Previous, Queue, Repeat, RepeatOne, Shuffle, Volume,
} from './icons'
import { FavoriteButton, MoreButton } from './Tracks'

function Scrubber() {
  const box = useRef<HTMLDivElement>(null)
  const [aim, setAim] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const second = useSecond()
  const duration = useDuration()
  const at = (x: number) => {
    const r = box.current!.getBoundingClientRect()
    return Math.min(1, Math.max(0, (x - r.left) / r.width))
  }
  const done = duration ? Math.min(1, (dragging && aim !== null ? aim * duration : second) / duration) : 0
  return (
    <div
      ref={box} className="scrubber" role="slider" tabIndex={0} aria-label="Position" aria-valuemin={0}
      aria-valuemax={Math.round(duration)} aria-valuenow={second}
      aria-valuetext={`${clockTime(second)} of ${clockTime(duration)}`}
      style={{ '--done': done } as React.CSSProperties}
      onKeyDown={(e) => {
        // Shift with an arrow changes track, here as everywhere.
        if (e.shiftKey) return
        const step = { ArrowLeft: -5, ArrowRight: 5, PageDown: -30, PageUp: 30 }[e.key]
        if (step) player.seek(clock.time + step)
        else if (e.key === 'Home') player.seek(0)
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
      onPointerDown={(e) => {
        setDragging(true)
        e.currentTarget.setPointerCapture(e.pointerId)
        setAim(at(e.clientX))
      }}
      onPointerMove={(e) => (dragging || e.pointerType === 'mouse') && setAim(at(e.clientX))}
      onPointerUp={(e) => {
        setDragging(false)
        if (duration) player.seek(at(e.clientX) * duration)
        setAim(null)
      }}
      onPointerCancel={() => {
        setDragging(false)
        setAim(null)
      }}
      onPointerLeave={() => !dragging && setAim(null)}
    >
      <span className="track-line"><span /></span>
      {aim !== null && duration > 0 && <span className="aim" style={{ left: `${aim * 100}%` }}>{clockTime(aim * duration)}</span>}
    </div>
  )
}

function Times() {
  const second = useSecond()
  const duration = useDuration()
  return <span className="times"><span>{clockTime(second)}</span> <span>{clockTime(duration)}</span></span>
}

function VolumeControl() {
  const volume = usePlayer((s) => s.volume)
  const muted = usePlayer((s) => s.muted)
  const shown = muted ? 0 : volume
  return (
    <span className="volume">
      <button className="icon-button" onClick={player.toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted}>
        {shown === 0 ? <Muted /> : <Volume />}
      </button>
      <input
        type="range" min={0} max={1} step={0.01} value={shown} aria-label="Volume"
        style={{ '--fill': `${shown * 100}%` } as React.CSSProperties}
        onChange={(e) => player.setVolume(Number(e.target.value))}
      />
    </span>
  )
}

export function Transport() {
  const track = useCurrent()
  const playing = usePlayer((s) => s.playing)
  const loading = usePlayer((s) => s.loading)
  const shuffled = usePlayer((s) => s.shuffled)
  const repeat = usePlayer((s) => s.repeat)
  const last = usePlayer((s) => s.index >= s.queue.length - 1 && s.repeat !== 'all')
  const room = useListeningRoom()
  const panel = useUi((s) => s.panel)
  const setPanel = useUi((s) => s.setPanel)
  if (!track) return null

  const show = (p: 'lyrics' | 'queue') => {
    if (!room.open) {
      setPanel(p)
      room.enter()
    } else setPanel(panel === p ? null : p)
  }
  const roomLabel = room.open ? 'Close full view' : 'Open full view'
  const toggleRoom = room.open ? room.leave : room.enter

  return (
    <footer className="transport" aria-label="Player">
      <Scrubber />
      <div className="controls">
        <div className="now">
          <button className="now-art" onClick={toggleRoom} aria-label={roomLabel}><TrackArt track={track} eager /></button>
          <span className="now-words">
            {track.album?.path ? (
              <Link to={track.album.path} className="now-title">{track.title}</Link>
            ) : (
              <span className="now-title">{track.title}</span>
            )}
            {track.artistPath ? <Link to={track.artistPath}>{track.artist}</Link> : <span>{track.artist}</span>}
          </span>
          <FavoriteButton track={track} size={20} />
        </div>

        <div className="keys">
          <button className="icon-button extra-key" data-on={shuffled || undefined} aria-pressed={shuffled} aria-label="Shuffle" onClick={player.toggleShuffle}><Shuffle /></button>
          <button className="icon-button extra-key" aria-label="Previous" onClick={player.previous}><Previous size={22} /></button>
          <button className="main-key" aria-label={playing ? 'Pause' : 'Play'} data-loading={(loading && playing) || undefined} onClick={player.toggle}>
            {playing ? <Pause size={22} /> : <Play size={22} />}
          </button>
          <button className="icon-button" aria-label="Next" onClick={player.next} disabled={last}><Next size={22} /></button>
          <button
            className="icon-button extra-key" data-on={repeat !== 'off' || undefined} onClick={player.cycleRepeat}
            aria-label={{ off: 'Repeat is off', all: 'Repeating the queue', one: 'Repeating this song' }[repeat]}
          >
            {repeat === 'one' ? <RepeatOne /> : <Repeat />}
          </button>
        </div>

        <div className="extras">
          <Times />
          <VolumeControl />
          <button className="icon-button" aria-label="Lyrics" aria-pressed={room.open && panel === 'lyrics'} data-on={(room.open && panel === 'lyrics') || undefined} onClick={() => show('lyrics')}><Lyrics /></button>
          <button className="icon-button" aria-label="Queue" aria-pressed={room.open && panel === 'queue'} data-on={(room.open && panel === 'queue') || undefined} onClick={() => show('queue')}><Queue /></button>
          <MoreButton track={track} />
          <button className="icon-button" aria-label={roomLabel} onClick={toggleRoom}>{room.open ? <Collapse /> : <Expand />}</button>
        </div>
      </div>
    </footer>
  )
}
