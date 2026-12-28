/** `audius` tracks can no longer be browsed, but ones saved earlier still play. */
export type Source = 'song' | 'youtube' | 'file' | 'audius'

export interface Track {
  /** Globally unique, prefixed by source: `dz:`, `yt:`, `me:`, `au:`. */
  id: string
  source: Source
  title: string
  artist: string
  artistPath?: string
  album?: { title: string; path?: string }
  /** Seconds. 0 when the source does not say. */
  duration: number
  art: string | null
  artAlt?: string[]
  explicit?: boolean
  src?: string
}

export interface Collection {
  id: string
  kind: 'album' | 'playlist'
  title: string
  by: string
  byPath?: string
  path: string
  art: string | null
  count?: number
  date?: string
}

export interface Artist {
  id: string
  name: string
  path: string
  art: string | null
  followers?: number
}
