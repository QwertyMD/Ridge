import { openDB, type DBSchema } from 'idb'
import type { Track } from '../types'

export interface CutRow {
  id: string
  /** Per bin: loudness, brightness, heard (0 or 255). */
  bins: Uint8Array<ArrayBuffer>
}

export interface CacheRow {
  key: string
  value: unknown
  at: number
  until: number
}

interface Schema extends DBSchema {
  files: { key: string; value: { id: string; track: Track; audio: Blob; cover: Blob | null; at: number } }
  cuts: { key: string; value: CutRow }
  cache: { key: string; value: CacheRow; indexes: { at: number } }
}

let handle: ReturnType<typeof open> | null = null
const open = () =>
  openDB<Schema>('ridge', 2, {
    upgrade(d) {
      if (!d.objectStoreNames.contains('files')) d.createObjectStore('files', { keyPath: 'id' })
      if (!d.objectStoreNames.contains('cuts')) d.createObjectStore('cuts', { keyPath: 'id' })
      if (!d.objectStoreNames.contains('cache')) {
        d.createObjectStore('cache', { keyPath: 'key' }).createIndex('at', 'at')
      }
    },
  })

export const db = () => (handle ??= open())
