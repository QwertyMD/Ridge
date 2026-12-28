import { db } from '../state/db'
import type { Track } from '../types'

/** The listener's own files. They stay in this browser and are never uploaded. */

export const isAudio = (f: File) => f.type.startsWith('audio/') || /\.(mp3|flac|m4a|aac|ogg|opus|wav)$/i.test(f.name)

const artUrls = new Map<string, string>()

export async function importFiles(files: File[]): Promise<{ added: Track[]; failed: string[] }> {
  const { parseBlob, selectCover } = await import('music-metadata')
  const store = await db()
  void navigator.storage?.persist?.()
  const added: Track[] = []
  const failed: string[] = []

  for (const file of files.filter(isAudio)) {
    try {
      const id = `me:${await fingerprint(file)}`
      const meta = await parseBlob(file).catch(() => null)
      const cover = meta && selectCover(meta.common.picture)
      const guess = file.name.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]+/, '').split(/\s+-\s+/)
      const track: Track = {
        id,
        source: 'file',
        title: meta?.common.title || guess.at(-1) || file.name,
        artist: meta?.common.artist || (guess.length > 1 ? guess[0] : 'Unknown artist'),
        album: meta?.common.album ? { title: meta.common.album } : undefined,
        duration: meta?.format.duration ?? 0,
        art: null,
      }
      await store.put('files', {
        id,
        track,
        audio: file,
        cover: cover ? new Blob([cover.data as BlobPart], { type: cover.format }) : null,
        at: Date.now(),
      })
      added.push(await withArt(track))
    } catch {
      failed.push(file.name)
    }
  }
  return { added, failed }
}

/** Same file imported twice should land on the same id. */
async function fingerprint(file: File): Promise<string> {
  const head = await file.slice(0, 65536).arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-1', head)
  const hex = [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex}${file.size.toString(16)}`
}

/** Object URLs die with the page, so covers are re-issued on every load. */
async function withArt(track: Track): Promise<Track> {
  let url = artUrls.get(track.id)
  if (!url) {
    const row = await (await db()).get('files', track.id)
    if (!row?.cover) return { ...track, art: null }
    url = URL.createObjectURL(row.cover)
    artUrls.set(track.id, url)
  }
  return { ...track, art: url }
}

export async function allFiles(): Promise<Track[]> {
  const rows = await (await db()).getAll('files')
  return Promise.all(rows.sort((a, b) => b.at - a.at).map((r) => withArt(r.track)))
}

export async function fileUrl(track: Track): Promise<string> {
  const row = await (await db()).get('files', track.id)
  if (!row) throw new Error('File is no longer in this browser')
  return URL.createObjectURL(row.audio)
}

export async function removeFile(id: string) {
  await (await db()).delete('files', id)
  const url = artUrls.get(id)
  if (url) URL.revokeObjectURL(url)
  artUrls.delete(id)
}
