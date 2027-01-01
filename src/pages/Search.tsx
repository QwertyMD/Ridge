import { useSearchParams } from 'react-router'
import { normKey, useLoad } from '../lib/cache'
import { searchAlbums, searchArtists, searchPlaylists, searchSongs } from '../sources/catalogue'
import { searchYoutube, videoFromLink, videoIdIn } from '../sources/youtube'
import { useFiles } from '../state/files'
import { ArtistCards, Cards, Loading, RowGhost, Section } from '../ui/Bits'
import { TrackList } from '../ui/Tracks'

export function SearchPage() {
  const q = (useSearchParams()[0].get('q') ?? '').trim()
  if (!q) return <p className="note">Type a song, an artist or an album.</p>
  return videoIdIn(q) ? <PastedVideo link={q} /> : <Results key={q} q={q} />
}

function PastedVideo({ link }: { link: string }) {
  const video = useLoad(`paste:${videoIdIn(link) ?? link}`, () => videoFromLink(link))
  return (
    <Loading of={video} ghost={<RowGhost n={1} />} problem="YouTube did not answer.">
      {(track) =>
        track ? <Section title="From your link"><TrackList tracks={[track]} /></Section> : <p className="note">That video is private or gone.</p>
      }
    </Loading>
  )
}

function Results({ q }: { q: string }) {
  const key = normKey(q)
  const songs = useLoad(`s:t:${key}`, () => searchSongs(q))
  const artists = useLoad(`s:a:${key}`, () => searchArtists(q))
  const albums = useLoad(`s:l:${key}`, () => searchAlbums(q))
  const playlists = useLoad(`s:p:${key}`, () => searchPlaylists(q))
  const videos = useLoad(`s:v:${key}`, () => searchYoutube(q))
  const needle = q.toLowerCase()
  const own = useFiles((s) => s.list).filter((t) => `${t.title} ${t.artist} ${t.album?.title ?? ''}`.toLowerCase().includes(needle))

  if (!own.length && [songs, artists, albums, playlists, videos].every((r) => r.data?.length === 0)) {
    return <p className="note">Nothing found for “{q}”. Check the spelling, or paste a YouTube link.</p>
  }
  return (
    <>
      <h1 className="unseen">Results for {q}</h1>
      {own.length > 0 && <Section title="Your files"><TrackList tracks={own.slice(0, 10)} /></Section>}
      <Loading of={songs} ghost={<RowGhost />} problem="Search did not answer.">
        {(list) => list.length > 0 && <Section title="Songs"><TrackList tracks={list.slice(0, 12)} /></Section>}
      </Loading>
      {artists.data && artists.data.length > 0 && <Section title="Artists"><ArtistCards artists={artists.data} /></Section>}
      {albums.data && albums.data.length > 0 && <Section title="Albums"><Cards items={albums.data} /></Section>}
      <Loading of={videos} ghost={null} problem="YouTube search did not answer.">
        {(list) => list.length > 0 && <Section title="More on YouTube"><TrackList tracks={list} /></Section>}
      </Loading>
      {playlists.data && playlists.data.length > 0 && <Section title="Playlists"><Cards items={playlists.data} /></Section>}
    </>
  )
}
