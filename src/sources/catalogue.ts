import { apiUrl, cached, getJson } from '../lib/cache'
import type { Artist, Collection, Track } from '../types'

/** Songs, albums, artists, playlists and charts. Listings only; see youtube.ts for sound. */

interface RawArtist {
  id: number
  name: string
  picture_medium?: string
  picture_big?: string
  nb_fan?: number
}
interface RawAlbum {
  id: number
  title: string
  cover_medium?: string
  cover_big?: string
  nb_tracks?: number
  release_date?: string
  record_type?: string
  fans?: number
  artist?: RawArtist
}
export interface RawSong {
  id: number
  title: string
  duration: number
  explicit_lyrics?: boolean
  artist: RawArtist
  album?: RawAlbum
  contributors?: RawArtist[]
}
interface RawPlaylist {
  id: number
  title: string
  nb_tracks?: number
  picture_medium?: string
  picture_big?: string
  user?: { name: string }
  creator?: { name: string }
}
interface List<T> {
  data: T[]
}

const get = <T>(path: string, params: Record<string, string | number> = {}): Promise<T> => {
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
  const url = apiUrl(`/api/catalogue/${path}?${query}`)
  return cached(url, () => getJson<T>(url))
}
const list = async <T>(path: string, params?: Record<string, string | number>) => (await get<List<T>>(path, params)).data

export const toSong = (s: RawSong, album = s.album): Track => ({
  id: `dz:${s.id}`,
  source: 'song',
  title: s.title,
  artist: s.artist.name,
  artistPath: `/artist/${s.artist.id}`,
  album: album && { title: album.title, path: `/album/${album.id}` },
  duration: s.duration,
  art: album?.cover_big ?? album?.cover_medium ?? null,
  explicit: s.explicit_lyrics || undefined,
})
const toAlbum = (a: RawAlbum, artist = a.artist): Collection => ({
  id: `al:${a.id}`,
  kind: 'album',
  title: a.title,
  by: artist?.name ?? '',
  byPath: artist && `/artist/${artist.id}`,
  path: `/album/${a.id}`,
  art: a.cover_big ?? a.cover_medium ?? null,
  count: a.nb_tracks,
  date: a.release_date,
})
const toPlaylist = (p: RawPlaylist): Collection => ({
  id: `pl:${p.id}`,
  kind: 'playlist',
  title: p.title,
  by: (p.creator ?? p.user)?.name ?? '',
  path: `/mix/${p.id}`,
  art: p.picture_big ?? p.picture_medium ?? null,
  count: p.nb_tracks,
})
const toArtist = (a: RawArtist): Artist => ({
  id: `ar:${a.id}`,
  name: a.name,
  path: `/artist/${a.id}`,
  art: a.picture_big ?? a.picture_medium ?? null,
  followers: a.nb_fan,
})

/** Charts and playlists can list the same song twice. */
const songs = (raw: RawSong[]) =>
  [...new Map(raw.filter((s) => s.id > 0 && s.artist).map((s) => [s.id, s])).values()].map((s) => toSong(s))

export const topSongs = async (genre = 0) => songs(await list(`chart/${genre}/tracks`, { limit: 50 }))
export const topAlbums = async () => (await list<RawAlbum>('chart/0/albums', { limit: 24 })).map((a) => toAlbum(a))
export const topPlaylists = async () => (await list<RawPlaylist>('chart/0/playlists', { limit: 24 })).map(toPlaylist)
export const topArtists = async () => (await list<RawArtist>('chart/0/artists', { limit: 16 })).map(toArtist)

export const searchSongs = async (q: string) => songs(await list('search', { q, limit: 40 }))
/** The catalogue mixes collaborators in, so the name that was typed goes first. */
export const searchArtists = async (q: string) => {
  const found = (await list<RawArtist>('search/artist', { q, limit: 8 })).filter((a) => (a.nb_fan ?? 0) > 20)
  const fit = (a: RawArtist) => {
    const name = a.name.toLowerCase()
    const typed = q.toLowerCase()
    return name === typed ? 2 : name.startsWith(typed) ? 1 : 0
  }
  return found.toSorted((a, b) => fit(b) - fit(a)).map(toArtist)
}
export const searchAlbums = async (q: string) =>
  (await list<RawAlbum>('search/album', { q, limit: 12 })).map((a) => toAlbum(a))
export const searchPlaylists = async (q: string) =>
  (await list<RawPlaylist>('search/playlist', { q, limit: 12 })).map(toPlaylist)

export async function album(id: string) {
  const raw = await get<RawAlbum & { tracks: List<RawSong> }>(`album/${id}`)
  return { info: toAlbum(raw), tracks: raw.tracks.data.map((s) => toSong(s, raw)) }
}
export async function mix(id: string) {
  const raw = await get<RawPlaylist & { tracks: List<RawSong> }>(`playlist/${id}`)
  return { info: toPlaylist(raw), tracks: songs(raw.tracks.data) }
}
export async function artist(id: string) {
  const [info, top, albums, related] = await Promise.all([
    get<RawArtist>(`artist/${id}`),
    list<RawSong>(`artist/${id}/top`, { limit: 30 }),
    list<RawAlbum>(`artist/${id}/albums`, { limit: 60 }),
    list<RawArtist>(`artist/${id}/related`, { limit: 8 }),
  ])
  const newest = albums.toSorted((a, b) => (b.release_date ?? '').localeCompare(a.release_date ?? ''))
  const mine = (single: boolean) =>
    newest.filter((a) => (a.record_type === 'single') === single).map((a) => toAlbum(a, info))
  // Where rights are split up, the catalogue may list hardly any songs. The albums still do.
  const tracks = songs(top)
  if (tracks.length < 8) {
    const main = albums.filter((a) => a.record_type === 'album').toSorted((a, b) => (b.fans ?? 0) - (a.fans ?? 0)).slice(0, 3)
    const more = await Promise.all(main.map((a) => album(String(a.id)).catch(() => null)))
    const had = new Set(tracks.map((t) => t.title))
    for (const t of more.flatMap((m) => m?.tracks ?? [])) {
      if (had.has(t.title)) continue
      had.add(t.title)
      tracks.push(t)
    }
  }
  return {
    artist: toArtist(info),
    tracks,
    albums: mine(false),
    singles: mine(true),
    related: related.map(toArtist),
  }
}
export const artistRadio = async (id: string) => songs(await list(`artist/${id}/radio`, { limit: 40 }))

/** Beats per minute, when the catalogue knows it. */
export const tempo = async (track: Track) =>
  track.source === 'song' ? (await get<{ bpm?: number }>(`track/${track.id.slice(3)}`)).bpm || 0 : 0

/** Music to continue with once the queue runs out. */
export async function continueFrom(seed: Track, heard: Set<string>): Promise<Track[]> {
  let path = seed.artistPath
  if (!path) path = (await searchArtists(seed.artist))[0]?.path
  if (!path) return []
  return (await artistRadio(path.split('/').at(-1)!)).filter((t) => !heard.has(t.id)).slice(0, 15)
}
