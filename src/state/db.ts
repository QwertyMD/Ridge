import { openDB, type DBSchema } from 'idb'
import type { Track } from '../types'

export interface CutRow {
  id: string
  /** Per bin: loudness, brightness, heard (0 or 255). */
  bins: Uint8Array<ArrayBuffer>
}

interface Schema extends DBSchema {
  files: { key: string; value: { id: string; track: Track; audio: Blob; cover: Blob | null; at: number } }
  cuts: { key: string; value: CutRow }
}

let handle: ReturnType<typeof open> | null = null
const open = () =>
  openDB<Schema>('ridge', 1, {
    upgrade(d) {
      d.createObjectStore('files', { keyPath: 'id' })
      d.createObjectStore('cuts', { keyPath: 'id' })
    },
  })

export const db = () => (handle ??= open())
