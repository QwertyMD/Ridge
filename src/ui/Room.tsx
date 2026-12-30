import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useLoad } from '../lib/cache'
import { lyricsFor, type Line } from '../sources/lyrics'
import { clock, player, useCurrent, usePlayer } from '../state/player'
import { useUi } from '../state/ui'
import { useCalm } from './hooks'
import { Collapse, Expand } from './icons'
import { TrackList } from './Tracks'

function Synced({ lines }: { lines: Line[] }) {
  const [active, setActive] = useState(-1)
  const list = useRef<HTMLOListElement>(null)
  const heldUntil = useRef(0)
  const calm = useCalm()

  useEffect(() => {
    let frame = 0
    const loop = () => {
      frame = requestAnimationFrame(loop)
      // A touch early reads as on time.
      const t = clock.time + 0.18
      let i = lines.length - 1
      while (i >= 0 && lines[i].at > t) i--
      setActive(i)
    }
    loop()
    return () => cancelAnimationFrame(frame)
  }, [lines])

  useEffect(() => {
    const el = list.current
    const line = el?.children[Math.max(0, active)] as HTMLElement | undefined
    if (!el || !line || Date.now() < heldUntil.current) return
    el.scrollTo({ top: line.offsetTop - el.clientHeight * 0.36, behavior: calm ? 'auto' : 'smooth' })
  }, [active, calm])

  const hold = () => {
    heldUntil.current = Date.now() + 4000
  }
  return (
    <ol className="lyrics" ref={list} onWheel={hold} onTouchMove={hold}>
      {lines.map((l, i) => (
        <li key={i} data-now={i === active || undefined} data-past={i < active || undefined}>
          {l.text ? <button onClick={() => player.seek(l.at)}>{l.text}</button> : <span aria-hidden="true">&nbsp;</span>}
        </li>
      ))}
    </ol>
  )
}

function LyricsPanel() {
  const track = useCurrent()!
  const lyrics = useLoad(`lyrics-view:${track.id}`, () => lyricsFor(track))
  if (lyrics.error) {
    return (
      <div className="panel-note">
        <p>The lyrics service did not answer.</p>
        <button className="button" onClick={lyrics.retry}>Try again</button>
      </div>
    )
  }
  if (lyrics.loading) return <p className="panel-note">Looking for lyrics</p>
  if (lyrics.data?.synced?.length) return <Synced lines={lyrics.data.synced} />
  if (lyrics.data?.plain) return <div className="lyrics lyrics-plain" tabIndex={0}>{lyrics.data.plain}</div>
  return <p className="panel-note">No lyrics found for this song.</p>
}

function QueuePanel() {
  const queue = usePlayer((s) => s.queue)
  const index = usePlayer((s) => s.index)
  const carriedFrom = usePlayer((s) => s.carriedFrom)
  const from = index + 1
  const split = carriedFrom === null ? queue.length : Math.max(from, carriedFrom)
  const chosen = queue.slice(from, split)
  const carried = queue.slice(split)
  const remove = (offset: number) => (_: unknown, i: number) => (
    <button className="text-button" onClick={() => player.dropFromQueue(offset + i)}>Remove</button>
  )
  return (
    <div className="queue">
      {chosen.length > 0 && (
        <>
          <div className="queue-head">
            <h2>Up next</h2>
            <button className="text-button" onClick={player.clearUpcoming}>Clear</button>
          </div>
          <TrackList
            tracks={chosen} queueOffset={from} aside={remove(from)}
            onPlay={(i) => player.jump(from + i)} onMove={(a, b) => player.moveInQueue(from + a, from + b)}
          />
        </>
      )}
      {carried.length > 0 && (
        <>
          <div className="queue-head">
            <h2>Similar songs after that</h2>
            <button className="text-button" onClick={() => player.setCarryOn(false)}>Stop adding</button>
          </div>
          <TrackList tracks={carried} queueOffset={split} aside={remove(split)} onPlay={(i) => player.jump(split + i)} />
        </>
      )}
      {!chosen.length && !carried.length && (
        <p className="panel-note">Nothing after this. Add songs from the menu on any song.</p>
      )}
    </div>
  )
}

const STILL_AFTER = 4500

export function Room({ leave }: { leave: () => void }) {
  const track = useCurrent()
  const panel = useUi((s) => s.panel)
  const playing = usePlayer((s) => s.playing)
  const [still, setStill] = useState(false)
  const [full, setFull] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  // With nobody touching anything, the controls step back and leave the record.
  useEffect(() => {
    let timer = 0
    const stir = () => {
      setStill(false)
      clearTimeout(timer)
      if (playing) timer = window.setTimeout(() => setStill(true), STILL_AFTER)
    }
    stir()
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((e) => addEventListener(e, stir, { passive: true }))
    return () => {
      clearTimeout(timer)
      events.forEach((e) => removeEventListener(e, stir))
    }
  }, [playing])
  useEffect(() => {
    document.documentElement.toggleAttribute('data-still', still)
    return () => document.documentElement.removeAttribute('data-still')
  }, [still])

  useEffect(() => {
    const watch = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', watch)
    root.current?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('fullscreenchange', watch)
      if (document.fullscreenElement) void document.exitFullscreen()
    }
  }, [])

  useEffect(() => {
    if (!track) leave()
  }, [track])
  if (!track) return null

  return (
    <div className="room" data-orbit={panel === 'visualizer' || undefined} ref={root} tabIndex={-1} role="main" aria-label="Full view">
      <div className="room-top">
        <button className="button" onClick={leave}><Collapse size={16} /> Close</button>
        {document.fullscreenEnabled && (
          <button
            className="button"
            onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
          >
            <Expand size={16} /> {full ? 'Exit full screen' : 'Full screen'}
          </button>
        )}
      </div>
      <div className="room-words" data-panel={panel && panel !== 'visualizer' ? panel : undefined}>
        <div key={track.id} className="room-title">
          <h1 data-long={track.title.length > 26 || undefined}>{track.title}</h1>
          <p>
            {track.artistPath ? <Link to={track.artistPath}>{track.artist}</Link> : track.artist}
          </p>
        </div>
        {panel === 'lyrics' && <LyricsPanel key={track.id} />}
        {panel === 'queue' && <QueuePanel />}
      </div>
    </div>
  )
}
