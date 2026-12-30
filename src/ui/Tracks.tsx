import { memo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { clockTime } from '../lib/format'
import { useLibrary } from '../state/library'
import { currentTrack, player, usePlayer } from '../state/player'
import { useUi } from '../state/ui'
import type { Track } from '../types'
import { TrackArt } from './Art'
import { Heart, HeartFull, More, Pause, Play } from './icons'

export function FavoriteButton({ track, size = 18 }: { track: Track; size?: number }) {
  const on = useLibrary((s) => s.favourites.includes(track.id))
  const toggle = useLibrary((s) => s.toggleFavourite)
  return (
    <button
      className="icon-button heart" data-on={on || undefined} aria-pressed={on}
      aria-label={on ? `Remove ${track.title} from favorites` : `Add ${track.title} to favorites`}
      onClick={() => toggle(track)}
    >
      {on ? <HeartFull size={size} /> : <Heart size={size} />}
    </button>
  )
}

export function MoreButton({ track, playlist }: { track: Track; playlist?: { id: string; index: number } }) {
  const open = useUi((s) => s.openMenu)
  return (
    <button
      className="icon-button more" aria-label={`More for ${track.title}`} aria-haspopup="menu"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        open({ track, x: r.right, y: r.bottom + 4, playlist })
      }}
    >
      <More size={18} />
    </button>
  )
}

const Bars = () => <span className="bars" aria-hidden="true"><i /><i /><i /></span>

interface RowProps {
  track: Track
  index: number
  numbered?: boolean
  bare?: boolean
  onPlay: (index: number) => void
  playlist?: string
  aside?: ReactNode
  /** Which part of the queue this row stands for, if it does. */
  queueIndex?: number
  drag?: { over: boolean; handlers: object }
}

const TrackRow = memo(function TrackRow(props: RowProps) {
  const { track, index, numbered, bare, onPlay, playlist, aside, queueIndex, drag } = props
  const state = usePlayer((s) => {
    const here = queueIndex === undefined ? currentTrack(s)?.id === track.id : s.index === queueIndex
    return here ? (s.playing ? 'playing' : 'paused') : undefined
  })
  const openMenu = useUi((s) => s.openMenu)
  const place = playlist ? { id: playlist, index } : undefined
  const act = () => (state ? player.toggle() : onPlay(index))

  return (
    <li
      className="row" data-state={state} data-over={drag?.over || undefined} onDoubleClick={act}
      onContextMenu={(e) => {
        e.preventDefault()
        openMenu({ track, x: e.clientX, y: e.clientY, playlist: place })
      }}
      {...drag?.handlers}
    >
      {numbered && <span className="row-number">{String(index + 1).padStart(2, '0')}</span>}
      {!bare && <TrackArt track={track} />}
      <span className="row-words">
        {/* The title's hit area is stretched over the row in CSS, so a tap anywhere plays. */}
        <button className="row-title" onClick={act} aria-label={`${state === 'playing' ? 'Pause' : 'Play'} ${track.title}`}>
          <span>{track.title}</span>
        </button>
        <span className="row-by">
          {track.explicit && <span className="explicit" title="Explicit">E</span>}
          {track.artistPath ? <Link to={track.artistPath}>{track.artist}</Link> : track.artist}
        </span>
      </span>
      <span className="row-state">{state === 'playing' ? <Bars /> : state === 'paused' ? <Pause size={14} /> : <Play size={14} />}</span>
      {aside}
      <FavoriteButton track={track} />
      <span className="row-time">{track.duration ? clockTime(track.duration) : ''}</span>
      <MoreButton track={track} playlist={place} />
    </li>
  )
})

interface ListProps {
  tracks: Track[]
  numbered?: boolean
  /** Hides covers, for albums where they would all be the same. */
  bare?: boolean
  columns?: boolean
  playlist?: string
  aside?: (track: Track, index: number) => ReactNode
  onPlay?: (index: number) => void
  onMove?: (from: number, to: number) => void
  queueOffset?: number
}

export function TrackList({ tracks, numbered, bare, columns, playlist, aside, onPlay, onMove, queueOffset }: ListProps) {
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  const latest = useRef(tracks)
  latest.current = tracks
  const [play] = useState(() => (index: number) => player.play(latest.current, index))

  const handlers = (i: number) => ({
    draggable: true,
    onKeyDown: (e: React.KeyboardEvent) => {
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      const to = i + step
      if (!e.altKey || !step || to < 0 || to >= tracks.length) return
      e.preventDefault()
      onMove?.(i, to)
      const list = e.currentTarget.parentElement
      requestAnimationFrame(() => list?.children[to]?.querySelector<HTMLElement>('.row-title')?.focus())
    },
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('application/x-ridge', String(i))
      setDrag({ from: i, over: i })
    },
    onDragOver: (e: DragEvent) => {
      if (!drag) return
      e.preventDefault()
      if (drag.over !== i) setDrag({ ...drag, over: i })
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      if (drag && drag.from !== i) onMove?.(drag.from, i)
      setDrag(null)
    },
    onDragEnd: () => setDrag(null),
  })

  return (
    <ol className="rows" data-columns={columns || undefined}>
      {tracks.map((t, i) => (
        <TrackRow
          key={onMove || queueOffset !== undefined ? `${t.id} ${i}` : t.id}
          track={t} index={i} numbered={numbered} bare={bare} onPlay={onPlay ?? play} playlist={playlist}
          aside={aside?.(t, i)} queueIndex={queueOffset === undefined ? undefined : queueOffset + i}
          drag={onMove && { over: drag?.over === i && drag.from !== i, handlers: handlers(i) }}
        />
      ))}
    </ol>
  )
}
