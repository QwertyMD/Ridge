import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { clockTime } from '../lib/format'
import { useLoad } from '../lib/cache'
import { artistRadio, topAlbums, topArtists, topPlaylists, topSongs } from '../sources/catalogue'
import { tracksOf, useLibrary } from '../state/library'
import { player, useCurrent, usePlayer } from '../state/player'
import type { Track } from '../types'
import { Art, TrackArt } from '../ui/Art'
import { ArtistCards, CardGhost, Cards, Loading, RowGhost, Section, SongCards } from '../ui/Bits'
import { useIdleCover, useListeningRoom } from '../ui/hooks'
import { Collapse, Expand, Left, Pause, Play, Right, Wave } from '../ui/icons'
import { FavoriteButton, MoreButton, TrackList } from '../ui/Tracks'

/** Catalogue genre ids. */
const GENRES: [number, string][] = [
  [0, 'All genres'], [132, 'Pop'], [116, 'Rap'], [152, 'Rock'], [113, 'Dance'], [165, 'R&B'], [106, 'Electronic'],
  [85, 'Alternative'], [129, 'Jazz'], [98, 'Classical'], [464, 'Metal'], [144, 'Reggae'],
]

function GenrePicker({ genre, onChange }: { genre: number; onChange: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const selected = GENRES.findIndex(([id]) => id === genre)

  useLayoutEffect(() => {
    const button = trigger.current
    const list = menu.current
    if (!button || !list) return
    const place = () => {
      const { top, bottom } = button.getBoundingClientRect()
      const below = innerHeight - bottom
      list.toggleAttribute('data-above', top > below)
      list.style.setProperty('--space', `${Math.max(top, below)}px`)
    }
    const outside = (event: PointerEvent) => {
      if (!button.parentElement?.contains(event.target as Node)) setOpen(false)
    }
    place()
    const active = list.querySelector<HTMLButtonElement>('[aria-checked=true]')
    active?.focus({ preventScroll: true })
    if (active) list.scrollTop = active.offsetTop + active.offsetHeight - list.clientHeight
    addEventListener('pointerdown', outside)
    addEventListener('resize', place)
    addEventListener('scroll', place)
    return () => {
      removeEventListener('pointerdown', outside)
      removeEventListener('resize', place)
      removeEventListener('scroll', place)
    }
  }, [open])

  const close = () => {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  return (
    <div className="genre" onBlur={(e) => {
      if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
    }}>
      <button
        ref={trigger} className="genre-trigger" aria-haspopup="menu" aria-expanded={open}
        aria-label={`Genre, ${GENRES[selected][1]}`} onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
          e.preventDefault()
          setOpen(true)
        }}
      >
        {GENRES[selected][1]} <Collapse size={15} />
      </button>
      {open && (
        <div ref={menu} className="genre-menu" role="menu" aria-label="Genre" onKeyDown={(e) => {
          if (e.key === 'Escape') return close()
          if (e.key === 'Tab') {
            if (e.shiftKey) e.preventDefault()
            return close()
          }
          const items = [...e.currentTarget.querySelectorAll('button')]
          const here = items.indexOf(document.activeElement as HTMLButtonElement)
          const step = { ArrowDown: 2, ArrowUp: -2, ArrowRight: 1, ArrowLeft: -1 }[e.key]
          let next = -1
          if (step) next = (here + step + items.length) % items.length
          else if (e.key === 'Home') next = 0
          else if (e.key === 'End') next = items.length - 1
          else if (/^[a-z]$/i.test(e.key)) {
            const match = items.slice(here + 1).concat(items.slice(0, here + 1))
              .find((item) => item.textContent?.toLowerCase().startsWith(e.key.toLowerCase()))
            if (match) next = items.indexOf(match)
          }
          if (next < 0) return
          e.preventDefault()
          items[next].focus()
        }}>
          {GENRES.map(([id, name]) => (
            <button key={id} role="menuitemradio" aria-checked={id === genre} tabIndex={-1}
              onClick={() => { onChange(id); close() }}>
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The song on the record, named as large as it will go. Starts as the most played song today. */
function Hero({ songs, loading }: { songs: Track[]; loading: boolean }) {
  const current = useCurrent()
  const playing = usePlayer((s) => s.playing)
  const { enter } = useListeningRoom()
  const [slide, setSlide] = useState(0)
  const total = Math.min(5, songs.length)
  const index = slide < total ? slide : 0
  const track = current ?? songs[index]
  useIdleCover(track?.art, track?.artAlt)

  if (!track) return (
    <section className="hero" aria-busy={loading}>
      <div className="feature">
        <div className="eyebrow"><Wave /> Ridge</div>
        <h1 data-size="m">{loading ? 'Loading charts' : 'Your music'}</h1>
        {!loading && (
          <div className="buttons">
            <Link className="button solid" to="/files">Open your files</Link>
            <Link className="button" to="/library">Library</Link>
          </div>
        )}
      </div>
      <div className="sleeve"><Art art={null} /></div>
    </section>
  )
  // The part in brackets is credit, not title, and it would halve the size of the rest.
  const title = track.title.replace(/\s*[([].*$/, '') || track.title
  const size = title.length > 26 ? 's' : title.length > 13 ? 'm' : title.length > 7 ? 'l' : undefined
  const on = Boolean(current) && playing
  const cover = <TrackArt key={track.id} track={track} eager />
  return (
    <section className="hero" aria-label={current ? 'On the record' : 'Featured tracks'}>
      <div className="feature">
        <div className="eyebrow"><Wave size={20} /> {current ? (playing ? 'Now playing' : 'On the record') : 'Featured track'}</div>
        <div aria-live="polite" aria-atomic="true" className="feature-title">
          <h1 title={track.title} data-size={size}>{title}</h1>
          <p>
            {track.artistPath ? <Link to={track.artistPath}>{track.artist}</Link> : <span>{track.artist}</span>}
            {track.duration > 0 && <small>{clockTime(track.duration)}</small>}
          </p>
        </div>
        <div className="buttons">
          <button className="button solid big" onClick={() => current ? player.toggle() : player.play(songs, index)}>
            {on ? <Pause size={19} /> : <Play size={19} />} {on ? 'Pause' : 'Play'}
          </button>
          <FavoriteButton track={track} size={21} />
          <MoreButton track={track} />
        </div>
        {current ? (
          <button className="open-room" onClick={enter}><Expand size={16} /> Full view</button>
        ) : total > 1 && (
          <div className="rotation" role="group" aria-label="Choose featured track">
            <button className="icon-button" aria-label="Previous featured track" onClick={() => setSlide((index + total - 1) % total)}><Left size={16} /></button>
            <button className="icon-button" aria-label="Next featured track" onClick={() => setSlide((index + 1) % total)}><Right size={16} /></button>
            <span className="position">{String(index + 1).padStart(2, '0')}</span>
            {songs.slice(0, total).map((song, i) => (
              <button
                className="tick" key={song.id} aria-label={`Feature ${song.title} by ${song.artist}`}
                aria-pressed={i === index} onClick={() => setSlide(i)}
              >
                <span aria-hidden="true" className="preview"><TrackArt track={song} /></span>
              </button>
            ))}
            <span className="position">{String(total).padStart(2, '0')}</span>
          </div>
        )}
      </div>
      {current ? (
        <button className="sleeve" onClick={enter} aria-label="Open full view">{cover}</button>
      ) : track.album?.path ? (
        <Link className="sleeve" to={track.album.path} aria-label={`View album ${track.album.title}`}>{cover}</Link>
      ) : <div className="sleeve">{cover}</div>}
    </section>
  )
}

const charts = ['Top songs', 'Albums', 'Playlists', 'Artists'] as const

export function HomePage() {
  const [genre, setGenre] = useState(0)
  const [chart, setChart] = useState<typeof charts[number]>('Top songs')
  const heard = useLibrary((s) => s.heard)
  const kept = useLibrary((s) => s.tracks)
  const recent = tracksOf(heard.slice(0, 14).map((h) => h.id), kept)
  // The artist heard most among the latest songs, not merely the last one.
  const seeds = recent.filter((t) => t.source === 'song' && t.artistPath)
  const seed = seeds.toSorted(
    (a, b) => seeds.filter((t) => t.artist === b.artist).length - seeds.filter((t) => t.artist === a.artist).length,
  )[0]

  const top = useLoad(`top:${genre}`, () => topSongs(genre))
  const radio = useLoad(seed ? `radio:${seed.artistPath}` : null, () => artistRadio(seed!.artistPath!.split('/').at(-1)!))
  const playlists = useLoad(chart === 'Playlists' ? 'playlists' : null, topPlaylists)
  const albums = useLoad(chart === 'Albums' ? 'albums' : null, topAlbums)
  const artists = useLoad(chart === 'Artists' ? 'artists' : null, topArtists)

  return (
    <>
      <Hero key={genre} songs={top.data ?? []} loading={top.loading} />
      {recent.length > 0 && (
        <Section title="Listen again" aside={<Link to="/history">History</Link>}><SongCards tracks={recent} /></Section>
      )}
      <section className="charts" aria-label="Charts">
        <header>
          <div className="categories" role="group" aria-label="Chart type">
            {charts.map((name) => (
              <button key={name} aria-pressed={chart === name} onClick={() => setChart(name)}>{name}</button>
            ))}
          </div>
          {chart === 'Top songs' && (
            <div className="chart-tools">
              <GenrePicker genre={genre} onChange={setGenre} />
              <button className="button" disabled={!top.data?.length} onClick={() => player.play(top.data!)}><Play size={15} /> Play all</button>
            </div>
          )}
        </header>
        {chart === 'Top songs' && (
          <Loading of={top} ghost={<RowGhost n={10} columns />} problem="The charts did not load.">
            {(list) => list.length ? <TrackList tracks={list.slice(0, 20)} columns numbered /> : <p className="note">No chart for this genre right now.</p>}
          </Loading>
        )}
        {chart === 'Albums' && <Loading of={albums} ghost={<CardGhost />} problem="Albums did not load.">{(l) => <Cards items={l} grid />}</Loading>}
        {chart === 'Playlists' && <Loading of={playlists} ghost={<CardGhost />} problem="Playlists did not load.">{(l) => <Cards items={l} grid />}</Loading>}
        {chart === 'Artists' && <Loading of={artists} ghost={<CardGhost />} problem="Artists did not load.">{(l) => <ArtistCards artists={l} grid />}</Loading>}
      </section>
      {seed && radio.data && radio.data.length > 0 && (
        <Section title={`Because you play ${seed.artist}`}><SongCards tracks={radio.data.slice(0, 16)} /></Section>
      )}
    </>
  )
}
