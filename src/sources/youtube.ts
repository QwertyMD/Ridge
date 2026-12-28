import { apiUrl, cached, getJson, HttpError } from '../lib/cache'
import type { Track } from '../types'

/**
 * Sound comes from YouTube's own embedded player, kept out of sight by choice of the
 * owner, although YouTube's terms ask for it to be visible. The local server only tells us
 * which video holds a song.
 */
export function videoIdIn(text: string): string | null {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const id =
    host === 'youtu.be'
      ? url.pathname.slice(1)
      : host === 'youtube.com'
        ? (url.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(url.pathname)?.[1] ?? '')
        : ''
  return /^[\w-]{11}$/.test(id) ? id : null
}

const toTrack = (id: string, title: string, channel: string): Track => ({
  id: `yt:${id}`,
  source: 'youtube',
  title,
  artist: channel.replace(/ - Topic$/, ''),
  duration: 0,
  art: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
})

export async function videoFromLink(link: string): Promise<Track | null> {
  const id = videoIdIn(link)
  if (!id) return null
  const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)
  try {
    const info = await cached(`yt:${id}`, () =>
      getJson<{ title: string; author_name: string }>(`https://www.youtube.com/oembed?url=${watch}&format=json`),
    )
    return toTrack(id, info.title, info.author_name)
  } catch (error) {
    if (error instanceof HttpError && error.status < 500) return null
    throw error
  }
}

interface Found {
  id: string
  title: string
  artist: string
  duration: number
}

export const searchYoutube = async (q: string): Promise<Track[]> =>
  (await getJson<Found[]>(apiUrl(`/api/youtube?q=${encodeURIComponent(q)}`))).map((f) => ({
    ...toTrack(f.id, f.title, f.artist),
    duration: f.duration,
  }))

const SLOT = 'ridge:videos'
const MONTH = 30 * 24 * 3600_000
type Known = Record<string, { at: number; ids: string[] }>
const readKnown = (): Known => {
  try {
    return JSON.parse(localStorage.getItem(SLOT) ?? '{}') as Known
  } catch {
    return {}
  }
}

/** Videos that hold this song, best first. */
export function videosFor(track: Track): Promise<string[]> {
  if (track.source === 'youtube') return Promise.resolve([track.id.slice(3)])
  const kept = readKnown()[track.id]
  if (kept && Date.now() - kept.at < MONTH) return Promise.resolve(kept.ids)
  return cached(`videos:${track.id}`, async () => {
    const query = new URLSearchParams({ title: track.title, artist: track.artist, duration: String(track.duration) })
    const ids = (await getJson<Found[]>(apiUrl(`/api/match?${query}`))).map((f) => f.id)
    try {
      const all = Object.entries({ ...readKnown(), [track.id]: { at: Date.now(), ids } })
      localStorage.setItem(SLOT, JSON.stringify(Object.fromEntries(all.slice(-1500))))
    } catch {
      // Without storage the song is simply looked up again next time.
    }
    return ids
  })
}

/** Remembers that a video refused to play here, so the next one is tried first. */
export function demoteVideo(track: Track, id: string) {
  const all = readKnown()
  const kept = all[track.id]
  if (!kept) return
  kept.ids = [...kept.ids.filter((x) => x !== id), id]
  try {
    localStorage.setItem(SLOT, JSON.stringify(all))
  } catch {
    // Not remembering only costs one extra attempt.
  }
}

interface YTPlayer {
  loadVideoById(o: { videoId: string; startSeconds?: number }): void
  playVideo(): void
  pauseVideo(): void
  stopVideo(): void
  seekTo(s: number, allow: boolean): void
  setVolume(v: number): void
  mute(): void
  unMute(): void
  getCurrentTime(): number
  getDuration(): number
}
interface YTApi {
  Player: new (el: HTMLElement, options: object) => YTPlayer
}
declare global {
  interface Window {
    YT?: YTApi
    onYouTubeIframeAPIReady?: () => void
  }
}

let api: Promise<YTApi> | null = null
const loadApi = () =>
  (api ??= new Promise<YTApi>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      api = null
      reject(new Error('YouTube player did not load'))
    }
    document.head.append(script)
  }))

export interface VideoEvents {
  onPlaying(): void
  onPaused(): void
  onBuffering(): void
  onEnded(): void
  onError(): void
  /** The browser wants another click before it allows sound. */
  onBlocked(): void
}

/** The element the player mounts into is owned by the layout, which registers it here. */
let mount: HTMLElement | null = null
export const setVideoMount = (el: HTMLElement | null) => {
  mount = el
}

let player: Promise<YTPlayer> | null = null
export function videoPlayer(events: VideoEvents): Promise<YTPlayer> {
  return (player ??= loadApi()
    .then(
      (yt) =>
        new Promise<YTPlayer>((resolve, reject) => {
          if (!mount) return reject(new Error('Video player has nowhere to go'))
          const host = document.createElement('div')
          mount.append(host)
          const instance = new yt.Player(host, {
            width: '100%',
            height: '100%',
            playerVars: { playsinline: 1, rel: 0, origin: location.origin },
            events: {
              onReady: () => resolve(instance),
              onStateChange: ({ data }: { data: number }) => {
                if (data === 1) events.onPlaying()
                else if (data === 2) events.onPaused()
                else if (data === 3) events.onBuffering()
                else if (data === 0) events.onEnded()
              },
              onError: () => events.onError(),
              onAutoplayBlocked: () => events.onBlocked(),
            },
          })
        }),
    )
    .catch((error) => {
      player = null
      throw error
    }))
}
