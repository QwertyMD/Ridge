import { cached, DAY, getJson, HttpError } from '../lib/cache'
import type { Track } from '../types'

export interface Line {
  at: number
  text: string
}
export interface Lyrics {
  synced: Line[] | null
  plain: string | null
}
interface Raw {
  trackName: string
  artistName: string
  duration: number
  instrumental: boolean
  plainLyrics: string | null
  syncedLyrics: string | null
}

export function parseLrc(text: string): Line[] {
  const lines: Line[] = []
  for (const row of text.split('\n')) {
    const stamps = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]
    if (!stamps.length) continue
    const words = row.replace(/\[[^\]]*\]/g, '').trim()
    for (const [, m, s] of stamps) lines.push({ at: Number(m) * 60 + Number(s), text: words })
  }
  return lines.sort((a, b) => a.at - b.at)
}

/** Uploads are often titled "Artist - Song (Official Video) [Free DL]". */
export function searchTerms(track: Pick<Track, 'title' | 'artist'>): { artist: string; title: string } {
  let title = track.title
    .replace(/[([](?:official|free|audio|video|lyric|prod|visuali[sz]er|hd|4k|remaster|out now)[^)\]]*[)\]]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  let artist = track.artist
  const parts = title.split(/\s+[-–—]\s+/)
  if (parts.length === 2) [artist, title] = parts
  return { artist: artist.trim(), title: title.trim() }
}

const plainName = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export function lyricsFor(track: Track): Promise<Lyrics | null> {
  return cached(
    `v1:lyrics:${track.id}`,
    async () => {
      const { artist, title } = searchTerms(track)
      const query = new URLSearchParams({ track_name: title, artist_name: artist })
      let found: Raw[]
      try {
        found = await getJson<Raw[]>(`https://lrclib.net/api/search?${query}`)
      } catch (error) {
        if (error instanceof HttpError && error.status < 500) return null
        throw error
      }
      const matches = found.filter(
        (r) => !r.instrumental && (r.plainLyrics || r.syncedLyrics) && plainName(r.trackName).includes(plainName(title)),
      )
      if (!matches.length) return null
      // Timing only holds for the same recording.
      const timed = matches.find((r) => r.syncedLyrics && Math.abs(r.duration - track.duration) <= 3)
      const best = timed ?? matches[0]
      return {
        synced: timed?.syncedLyrics ? parseLrc(timed.syncedLyrics) : null,
        plain: best.plainLyrics ?? best.syncedLyrics?.replace(/\[[^\]]*\]\s?/g, '') ?? null,
      }
    },
    { ttl: 30 * DAY, emptyTtl: 7 * DAY, persist: true },
  )
}
