import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { Loaded } from '../lib/cache'
import { player } from '../state/player'
import type { Artist, Collection, Track } from '../types'
import { Art, TrackArt } from './Art'
import { Play } from './icons'

/** One line of covers that scrolls sideways, or a full grid. */
export function Cards({ items, grid }: { items: Collection[]; grid?: boolean }) {
  return (
    <ul className={grid ? 'cards grid' : 'cards'}>
      {items.map((c) => (
        <li key={c.id} className="card">
          <Link to={c.path}>
            <Art art={c.art} />
            <span className="card-title">{c.title}</span>
          </Link>
          <span className="card-by">
            {c.byPath ? <Link to={c.byPath}>{c.by}</Link> : c.by}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function ArtistCards({ artists, grid }: { artists: Artist[]; grid?: boolean }) {
  return (
    <ul className={grid ? 'cards grid' : 'cards'}>
      {artists.map((a) => (
        <li key={a.id} className="card round">
          <Link to={a.path}>
            <Art art={a.art} />
            <span className="card-title">{a.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function SongCards({ tracks }: { tracks: Track[] }) {
  return (
    <ul className="cards">
      {tracks.map((t, i) => (
        <li key={t.id} className="card">
          <button onClick={() => player.play(tracks, i)} aria-label={`Play ${t.title} by ${t.artist}`}>
            <span className="card-face">
              <TrackArt track={t} />
              <span className="card-play"><Play size={18} /></span>
            </span>
            <span className="card-title">{t.title}</span>
          </button>
          <span className="card-by">{t.artistPath ? <Link to={t.artistPath}>{t.artist}</Link> : t.artist}</span>
        </li>
      ))}
    </ul>
  )
}

export function Section({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <header>
        <h2>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  )
}

export function CardGhost() {
  return (
    <ul className="cards" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="card ghost"><span className="art" /><span className="ghost-line" /></li>
      ))}
    </ul>
  )
}

export function RowGhost({ n = 8, columns }: { n?: number; columns?: boolean }) {
  return (
    <ol className="rows" data-columns={columns || undefined} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <li key={i} className="row ghost"><span className="art" /><span className="ghost-line" /></li>
      ))}
    </ol>
  )
}

export function Problem({ what, retry }: { what: string; retry?: () => void }) {
  return (
    <div className="note" role="alert">
      <p>{navigator.onLine ? what : 'You are offline. Your own files still play.'}</p>
      {retry && <button className="button" onClick={retry}>Try again</button>}
    </div>
  )
}

/** Shows a load in all its states, so no page has to spell them out. */
export function Loading<T>({ of, ghost, problem, children }: {
  of: Loaded<T>
  ghost: ReactNode
  problem: string
  children: (data: T) => ReactNode
}) {
  if (of.error) return <Problem what={problem} retry={of.retry} />
  if (of.data === undefined) return <>{ghost}</>
  return <>{children(of.data)}</>
}
