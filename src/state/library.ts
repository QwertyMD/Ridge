import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Artist, Collection, Track } from '../types'
import { toast } from './ui'

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
}
export interface Heard {
  id: string
  at: number
}

export interface LibraryData {
  /** Every track the listener has kept, by id. The lists below only hold ids. */
  tracks: Record<string, Track>
  favourites: string[]
  playlists: Playlist[]
  sets: Collection[]
  artists: Artist[]
  heard: Heard[]
}

interface Library extends LibraryData {
  toggleFavourite: (t: Track) => void
  toggleSet: (c: Collection) => void
  toggleArtist: (a: Artist) => void
  createPlaylist: (name: string, tracks?: Track[]) => string
  renamePlaylist: (id: string, name: string) => void
  deletePlaylist: (id: string) => void
  addTo: (id: string, tracks: Track[]) => void
  removeAt: (id: string, index: number) => void
  move: (id: string, from: number, to: number) => void
  markHeard: (t: Track) => void
  clearHeard: () => void
  forget: (trackId: string) => void
  replaceAll: (data: LibraryData) => void
}

const EMPTY: LibraryData = { tracks: {}, favourites: [], playlists: [], sets: [], artists: [], heard: [] }

/** Drops tracks nothing refers to any more. */
function prune(s: LibraryData): Record<string, Track> {
  const used = new Set([...s.favourites, ...s.playlists.flatMap((p) => p.trackIds), ...s.heard.map((h) => h.id)])
  return Object.fromEntries(Object.entries(s.tracks).filter(([id]) => used.has(id)))
}

/** Tracks saved by the first version point at pages that no longer exist. */
export const modern = (t: Track): Track =>
  t.source === 'song' || t.source === 'file' || t.source === 'youtube'
    ? t
    : { ...t, artistPath: undefined, album: t.album && { title: t.album.title } }

/** Object URLs do not survive a reload, so they are never written down. */
const storable = (t: Track): Track => (t.art?.startsWith('blob:') ? { ...t, art: null } : t)

const keep = (tracks: Record<string, Track>, add: Track[]) => ({
  ...tracks,
  ...Object.fromEntries(add.map((t) => [t.id, storable(t)])),
})

export const moveItem = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export const useLibrary = create<Library>()(
  persist(
    (set, get) => {
      const edit = (id: string, change: (p: Playlist) => Playlist) =>
        set((s) => ({ playlists: s.playlists.map((p) => (p.id === id ? change(p) : p)) }))

      return {
        ...EMPTY,

        toggleFavourite: (t) =>
          set((s) =>
            s.favourites.includes(t.id)
              ? { favourites: s.favourites.filter((id) => id !== t.id) }
              : { favourites: [t.id, ...s.favourites], tracks: keep(s.tracks, [t]) },
          ),

        toggleSet: (c) => {
          const has = get().sets.some((x) => x.id === c.id)
          set((s) => ({ sets: has ? s.sets.filter((x) => x.id !== c.id) : [c, ...s.sets] }))
          toast(has ? `Removed ${c.title} from your library` : `Saved ${c.title} to your library`)
        },

        toggleArtist: (a) =>
          set((s) => ({
            artists: s.artists.some((x) => x.id === a.id)
              ? s.artists.filter((x) => x.id !== a.id)
              : [a, ...s.artists],
          })),

        createPlaylist: (name, tracks = []) => {
          const id = crypto.randomUUID()
          const playlist = { id, name, trackIds: tracks.map((t) => t.id), createdAt: Date.now() }
          set((s) => ({ playlists: [playlist, ...s.playlists], tracks: keep(s.tracks, tracks) }))
          return id
        },
        renamePlaylist: (id, name) => edit(id, (p) => ({ ...p, name })),
        deletePlaylist: (id) => {
          const { playlists } = get()
          const index = playlists.findIndex((p) => p.id === id)
          const gone = playlists[index]
          if (!gone) return
          set({ playlists: playlists.filter((p) => p.id !== id) })
          toast(`Deleted ${gone.name}`, {
            label: 'Undo',
            run: () => set((s) => ({ playlists: s.playlists.toSpliced(index, 0, gone) })),
          })
        },
        addTo: (id, tracks) => {
          const playlist = get().playlists.find((p) => p.id === id)
          if (!playlist) return
          const fresh = tracks.filter((t) => !playlist.trackIds.includes(t.id))
          set((s) => ({ tracks: keep(s.tracks, fresh) }))
          edit(id, (p) => ({ ...p, trackIds: [...p.trackIds, ...fresh.map((t) => t.id)] }))
          toast(fresh.length ? `Added to ${playlist.name}` : `Already in ${playlist.name}`)
        },
        removeAt: (id, index) => {
          const before = get().playlists.find((p) => p.id === id)
          if (!before) return
          const trackId = before.trackIds[index]
          edit(id, (p) => ({ ...p, trackIds: p.trackIds.toSpliced(index, 1) }))
          toast(`Removed from ${before.name}`, {
            label: 'Undo',
            run: () => edit(id, (p) => ({ ...p, trackIds: p.trackIds.toSpliced(index, 0, trackId) })),
          })
        },
        move: (id, from, to) => edit(id, (p) => ({ ...p, trackIds: moveItem(p.trackIds, from, to) })),

        markHeard: (t) =>
          set((s) => ({
            heard: [{ id: t.id, at: Date.now() }, ...s.heard.filter((h) => h.id !== t.id)].slice(0, 300),
            tracks: keep(s.tracks, [t]),
          })),
        clearHeard: () => set({ heard: [] }),

        forget: (trackId) =>
          set((s) => ({
            favourites: s.favourites.filter((id) => id !== trackId),
            heard: s.heard.filter((h) => h.id !== trackId),
            playlists: s.playlists.map((p) => ({ ...p, trackIds: p.trackIds.filter((id) => id !== trackId) })),
          })),

        replaceAll: (data) => set({ ...EMPTY, ...data }),
      }
    },
    {
      name: 'ridge:library',
      version: 2,
      migrate: (old) => {
        const s = old as LibraryData
        return {
          ...s,
          tracks: Object.fromEntries(Object.entries(s.tracks).map(([id, t]) => [id, modern(t)])),
          sets: [],
          artists: [],
        }
      },
      partialize: (s): LibraryData => ({
        tracks: prune(s),
        favourites: s.favourites,
        playlists: s.playlists,
        sets: s.sets,
        artists: s.artists,
        heard: s.heard,
      }),
    },
  ),
)

export const tracksOf = (ids: string[], tracks: Record<string, Track>) =>
  ids.map((id) => tracks[id]).filter((t): t is Track => Boolean(t))

/** Reads a backup file, refusing anything that is not one. */
export function parseBackup(text: string): LibraryData {
  const raw = JSON.parse(text) as Partial<LibraryData> & { ridge?: number; strim?: number }
  const lists = [raw.favourites, raw.playlists, raw.sets, raw.artists, raw.heard]
  if ((raw.ridge !== 1 && raw.strim !== 1) || typeof raw.tracks !== 'object' || !raw.tracks || !lists.every(Array.isArray)) {
    throw new Error('Not a Ridge backup')
  }
  return {
    tracks: raw.tracks,
    favourites: raw.favourites!,
    playlists: raw.playlists!,
    sets: raw.sets!,
    artists: raw.artists!,
    heard: raw.heard!,
  }
}

export function makeBackup(): string {
  const { tracks, favourites, playlists, sets, artists, heard } = useLibrary.getState()
  return JSON.stringify({ ridge: 1, tracks, favourites, playlists, sets, artists, heard }, null, 2)
}
