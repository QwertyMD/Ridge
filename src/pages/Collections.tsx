import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLoad, type Loaded } from '../lib/cache'
import { ago, count, longTime } from '../lib/format'
import { album, artist, mix } from '../sources/catalogue'
import { artOf, useFiles } from '../state/files'
import { tracksOf, useLibrary } from '../state/library'
import { player } from '../state/player'
import type { Collection, Track } from '../types'
import { Art } from '../ui/Art'
import { ArtistCards, Cards, Loading, Problem, RowGhost, Section } from '../ui/Bits'
import { useIdleCover } from '../ui/hooks'
import { Heart, HeartFull, Play, Shuffle } from '../ui/icons'
import { TrackList } from '../ui/Tracks'

function Head({ title, art, tracks, by, round, icon, facts, children }: {
  title: ReactNode
  art?: string | null
  /** Stands in for a cover on the listener's own lists. */
  icon?: ReactNode
  tracks: Track[]
  by?: ReactNode
  round?: boolean
  facts?: string
  children?: ReactNode
}) {
  useIdleCover(art)
  const length = tracks.reduce((sum, t) => sum + t.duration, 0)
  return (
    <div className="head" data-round={round || undefined}>
      {icon ? <span className="art icon-art">{icon}</span> : <Art art={art ?? null} eager />}
      <div>
        {typeof title === 'string' ? <h1 data-long={title.length > 26 || undefined}>{title}</h1> : title}
        <p>
          {by && <>{by}, </>}
          {facts ?? (tracks.length ? `${count(tracks.length, 'song')}, ${longTime(length)}` : 'no songs yet')}
        </p>
        <div className="buttons">
          <button className="button solid" disabled={!tracks.length} onClick={() => player.play(tracks)}><Play size={16} /> Play</button>
          <button className="button" disabled={tracks.length < 2} onClick={() => player.play(tracks, 0, { shuffled: true })}><Shuffle size={16} /> Shuffle</button>
          {children}
        </div>
      </div>
    </div>
  )
}

function SaveButton({ item }: { item: Collection }) {
  const on = useLibrary((s) => s.sets.some((x) => x.id === item.id))
  return (
    <button className="button" aria-pressed={on} onClick={() => useLibrary.getState().toggleSet(item)}>
      {on ? <HeartFull size={16} /> : <Heart size={16} />} {on ? 'Saved' : 'Save'}
    </button>
  )
}

function SetPage({ of, bare }: { of: Loaded<{ info: Collection; tracks: Track[] }>; bare?: boolean }) {
  return (
    <Loading of={of} ghost={<RowGhost n={10} />} problem="This did not load. It may have been taken down.">
      {({ info, tracks }) => (
        <>
          <Head
            title={info.title} art={info.art} tracks={tracks}
            by={<>{info.byPath ? <Link to={info.byPath}>{info.by}</Link> : info.by}{info.date && `, ${info.date.slice(0, 4)}`}</>}
          >
            <SaveButton item={info} />
          </Head>
          <TrackList tracks={tracks} numbered bare={bare} />
        </>
      )}
    </Loading>
  )
}

export function AlbumPage() {
  const { id = '' } = useParams()
  return <SetPage of={useLoad(`album:${id}`, () => album(id))} bare />
}
export function MixPage() {
  const { id = '' } = useParams()
  return <SetPage of={useLoad(`mix:${id}`, () => mix(id))} />
}

export function ArtistPage() {
  const { id = '' } = useParams()
  const data = useLoad(`artist:${id}`, () => artist(id))
  const following = useLibrary((s) => s.artists.some((a) => a.path === `/artist/${id}`))
  return (
    <Loading of={data} ghost={<RowGhost n={10} />} problem="This artist did not load.">
      {(d) => (
        <>
          <Head title={d.artist.name} art={d.artist.art} tracks={d.tracks} round facts={d.artist.followers ? count(d.artist.followers, 'fan') : ''}>
            <button className="button" aria-pressed={following} onClick={() => useLibrary.getState().toggleArtist(d.artist)}>
              {following ? 'Following' : 'Follow'}
            </button>
          </Head>
          <Section title="Popular"><TrackList tracks={d.tracks.slice(0, 10)} numbered /></Section>
          {d.albums.length > 0 && <Section title="Albums"><Cards items={d.albums} /></Section>}
          {d.singles.length > 0 && <Section title="Singles"><Cards items={d.singles} /></Section>}
          {d.related.length > 0 && <Section title="Similar artists"><ArtistCards artists={d.related} /></Section>}
        </>
      )}
    </Loading>
  )
}

export function PlaylistPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const playlist = useLibrary((s) => s.playlists.find((p) => p.id === id))
  const kept = useLibrary((s) => s.tracks)
  if (!playlist) return <Problem what="That playlist no longer exists." />
  const tracks = tracksOf(playlist.trackIds, kept)
  const { renamePlaylist, deletePlaylist, move } = useLibrary.getState()
  const title = editing ? (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault()
        const name = String(new FormData(e.currentTarget).get('name')).trim()
        if (name) renamePlaylist(id, name)
        setEditing(false)
      }}
    >
      <input name="name" defaultValue={playlist.name} aria-label="Playlist name" maxLength={80} autoFocus onKeyDown={(e) => e.key === 'Escape' && setEditing(false)} />
      <button className="button solid">Save</button>
    </form>
  ) : playlist.name
  return (
    <>
      <Head title={title} art={tracks[0] ? artOf(tracks[0]) : null} tracks={tracks}>
        {!editing && <button className="button" onClick={() => setEditing(true)}>Rename</button>}
        <button
          className="button"
          onClick={() => {
            navigate('/library')
            deletePlaylist(id)
          }}
        >
          Delete
        </button>
      </Head>
      {tracks.length ? (
        <>
          <TrackList tracks={tracks} playlist={id} onMove={(from, to) => move(id, from, to)} />
          {tracks.length > 1 && <p className="hint">Drag to reorder, or focus a song and press Alt with an arrow key.</p>}
        </>
      ) : (
        <p className="note">Search for a song, open its menu, and choose Add to a playlist.</p>
      )}
    </>
  )
}

export function FavoritesPage() {
  const tracks = tracksOf(useLibrary((s) => s.favourites), useLibrary((s) => s.tracks))
  return (
    <>
      <Head title="Favorites" icon={<HeartFull size={64} />} tracks={tracks} />
      {tracks.length ? <TrackList tracks={tracks} /> : <p className="note">Press the heart on any song to keep it here.</p>}
    </>
  )
}

export function HistoryPage() {
  const heard = useLibrary((s) => s.heard)
  const tracks = tracksOf(heard.map((h) => h.id), useLibrary((s) => s.tracks))
  const when = new Map(heard.map((h) => [h.id, h.at]))
  return (
    <>
      <Head title="History" art={tracks[0] ? artOf(tracks[0]) : null} tracks={tracks}>
        {tracks.length > 0 && <button className="button" onClick={() => useLibrary.getState().clearHeard()}>Clear</button>}
      </Head>
      {tracks.length ? (
        <TrackList tracks={tracks} aside={(t) => <span className="row-note">{ago(when.get(t.id) ?? 0)}</span>} />
      ) : (
        <p className="note">Songs appear here after twenty seconds of listening.</p>
      )}
    </>
  )
}

export function FilesPage() {
  const files = useFiles((s) => s.list)
  return (
    <>
      <Head title="Your files" art={files.find((f) => f.art)?.art ?? null} tracks={files}><AddFiles /></Head>
      {files.length ? <TrackList tracks={files} /> : (
        <p className="note">Drop audio files anywhere in this window. They stay in this browser, are never uploaded, and play offline.</p>
      )}
    </>
  )
}

function AddFiles() {
  return (
    <label className="button file-button">
      Add files
      <input
        type="file" accept="audio/*,.flac,.opus,.m4a" multiple
        onChange={(e) => {
          void useFiles.getState().add([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
    </label>
  )
}
