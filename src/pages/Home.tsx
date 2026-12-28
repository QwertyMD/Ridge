import { useState } from 'react'
import { Link } from 'react-router'
import { useLoad } from '../lib/cache'
import { artistRadio, topAlbums, topArtists, topPlaylists, topSongs } from '../sources/catalogue'
import { tracksOf, useLibrary } from '../state/library'
import { player, useCurrent, usePlayer } from '../state/player'
import type { Track } from '../types'
import { ArtistCards, CardGhost, Cards, Loading, RowGhost, Section, SongCards } from '../ui/Bits'
import { useIdleCover } from '../ui/hooks'
import { Pause, Play } from '../ui/icons'
import { FavoriteButton, TrackList } from '../ui/Tracks'

/** Catalogue genre ids. */
const GENRES: [number, string][] = [
  [0, 'Everything'], [132, 'Pop'], [116, 'Rap'], [152, 'Rock'], [113, 'Dance'], [165, 'R&B'], [106, 'Electronic'],
  [85, 'Alternative'], [129, 'Jazz'], [98, 'Classical'], [464, 'Metal'], [144, 'Reggae'],
]

/** The song on the record, named as large as it will go. Starts as the most played song today. */
function Hero({ first, play }: { first?: Track; play: () => void }) {
  const current = useCurrent()
  const playing = usePlayer((s) => s.playing)
  const track = current ?? first
  if (!track) return <div className="hero" />
  // The part in brackets is credit, not title, and it would halve the size of the rest.
  const title = track.title.replace(/\s*[([].*$/, '') || track.title
  const on = Boolean(current) && playing
  return (
    <section className="hero" aria-label={current ? 'On the record' : 'Most played today'}>
      <h1 data-size={title.length > 30 ? 's' : title.length > 14 ? 'm' : undefined}>{title}</h1>
      <p>{track.artistPath ? <Link to={track.artistPath}>{track.artist}</Link> : track.artist}</p>
      <div className="buttons">
        <button className="button solid big" onClick={() => (current ? player.toggle() : play())}>
          {on ? <Pause size={18} /> : <Play size={18} />} {on ? 'Pause' : 'Play'}
        </button>
        <FavoriteButton track={track} size={22} />
      </div>
    </section>
  )
}

export function HomePage() {
  const [genre, setGenre] = useState(0)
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
  const playlists = useLoad('playlists', topPlaylists)
  const albums = useLoad('albums', topAlbums)
  const artists = useLoad('artists', topArtists)
  useIdleCover(top.data?.[0]?.art)

  return (
    <>
      <Hero first={top.data?.[0]} play={() => player.play(top.data!)} />
      {recent.length > 0 && (
        <Section title="Listen again" aside={<Link to="/history">History</Link>}><SongCards tracks={recent} /></Section>
      )}
      <Section
        title="Top songs"
        aside={
          <button className="button" disabled={!top.data?.length} onClick={() => player.play(top.data!)}><Play size={14} /> Play all</button>
        }
      >
        <div className="chips" role="group" aria-label="Genre">
          {GENRES.map(([id, name]) => (
            <button key={id} aria-pressed={genre === id} onClick={() => setGenre(id)}>{name}</button>
          ))}
        </div>
        <Loading of={top} ghost={<RowGhost n={10} columns />} problem="The charts did not load.">
          {(list) => list.length ? <TrackList tracks={list.slice(0, 20)} columns numbered /> : <p className="note">No chart for this genre right now.</p>}
        </Loading>
      </Section>
      {seed && radio.data && radio.data.length > 0 && (
        <Section title={`Because you play ${seed.artist}`}><SongCards tracks={radio.data.slice(0, 16)} /></Section>
      )}
      <Section title="Popular playlists">
        <Loading of={playlists} ghost={<CardGhost />} problem="Playlists did not load.">{(l) => <Cards items={l} />}</Loading>
      </Section>
      <Section title="Popular albums">
        <Loading of={albums} ghost={<CardGhost />} problem="Albums did not load.">{(l) => <Cards items={l} />}</Loading>
      </Section>
      <Section title="Popular artists">
        <Loading of={artists} ghost={<CardGhost />} problem="Artists did not load.">{(l) => <ArtistCards artists={l} />}</Loading>
      </Section>
    </>
  )
}
