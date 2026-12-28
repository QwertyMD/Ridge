import { create } from 'zustand'
import { allFiles, importFiles, isAudio, removeFile } from '../sources/files'
import type { Track } from '../types'
import { useLibrary } from './library'
import { toast } from './ui'

interface Files {
  list: Track[]
  byId: Record<string, Track>
  importing: number
  load: () => Promise<void>
  add: (files: File[]) => Promise<void>
  remove: (t: Track) => Promise<void>
}

const index = (list: Track[]) => ({ list, byId: Object.fromEntries(list.map((t) => [t.id, t])) })

export const useFiles = create<Files>((set, get) => ({
  list: [],
  byId: {},
  importing: 0,
  load: async () => {
    try {
      set(index(await allFiles()))
    } catch {
      // No storage in this browser mode: there are simply no files.
    }
  },
  add: async (files) => {
    const audio = files.filter(isAudio)
    if (!audio.length) return toast('Those are not audio files')
    set({ importing: audio.length })
    try {
      const { added, failed } = await importFiles(audio)
      const ids = new Set(added.map((t) => t.id))
      set(index([...added, ...get().list.filter((t) => !ids.has(t.id))]))
      if (failed.length) toast(`Could not store ${failed.join(', ')}. The browser may be out of space.`)
      else toast(added.length === 1 ? `Added ${added[0].title}` : `Added ${added.length} tracks`)
    } catch {
      toast('This browser window does not allow storing files')
    } finally {
      set({ importing: 0 })
    }
  },
  remove: async (t) => {
    await removeFile(t.id)
    useLibrary.getState().forget(t.id)
    set(index(get().list.filter((x) => x.id !== t.id)))
    toast(`Removed ${t.title} from this browser`)
  },
}))

/** Covers of local files live under a new URL each visit; everything else carries its own. */
export const artOf = (t: Pick<Track, 'id' | 'art'>) =>
  t.id.startsWith('me:') ? (useFiles.getState().byId[t.id]?.art ?? null) : t.art
