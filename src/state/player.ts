import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { hash } from '../lib/format'
import { streamUrl } from '../sources/audius'
import { continueFrom, tempo } from '../sources/catalogue'
import { fileUrl } from '../sources/files'
import { demoteVideo, videoPlayer, videosFor, type VideoEvents } from '../sources/youtube'
import type { Track } from '../types'
import { openCut, record, saveCut } from './cut'
import { artOf } from './files'
import { modern, moveItem, useLibrary } from './library'
import { wear } from './room'
import { toast } from './ui'

export type Repeat = 'off' | 'all' | 'one'

interface Player {
  queue: Track[]
  index: number
  playing: boolean
  loading: boolean
  shuffled: boolean
  /** The order before shuffling, to go back to. */
  ordered: Track[] | null
  repeat: Repeat
  volume: number
  muted: boolean
  /** Keep going with similar music when the queue ends. */
  carryOn: boolean
  /** Queue position where the listener's own choices end and ours begin. */
  carriedFrom: number | null
}

export const usePlayer = create<Player>()(
  persist(
    (): Player => ({
      queue: [],
      index: 0,
      playing: false,
      loading: false,
      shuffled: false,
      ordered: null,
      repeat: 'off',
      volume: 0.85,
      muted: false,
      carryOn: true,
      carriedFrom: null,
    }),
    {
      name: 'ridge:player',
      version: 2,
      migrate: (old) => {
        const s = old as Player
        return { ...s, queue: (s.queue ?? []).map(modern), ordered: s.ordered?.map(modern) ?? null }
      },
      partialize: ({ queue, index, shuffled, ordered, repeat, volume, muted, carryOn, carriedFrom }) => ({
        queue, index, shuffled, ordered, repeat, volume, muted, carryOn, carriedFrom,
      }),
    },
  ),
)

const get = usePlayer.getState
const set = usePlayer.setState

export const currentTrack = (s: Player = get()): Track | null => s.queue[s.index] ?? null
export const useCurrent = () => usePlayer((s) => s.queue[s.index] ?? null)

/* ------------------------------------------------------------------ clock */

export const clock = { time: 0, duration: 0 }
const watchers = new Set<() => void>()
const announce = () => watchers.forEach((w) => w())

/** Visual controls can follow the playback clock without rendering React on every frame. */
export function watchClock(watch: () => void) {
  watchers.add(watch)
  return () => { watchers.delete(watch) }
}

/** Re-renders once per whole second, not once per frame. */
export const useSecond = () => useSyncExternalStore(watchClock, () => Math.floor(clock.time))
export const useDuration = () => useSyncExternalStore(watchClock, () => clock.duration)

/* ------------------------------------------------------------ audio graph */

// iOS suspends Web Audio when the screen locks, which would stop the music. There
// the elements play directly and the record stays uncut.
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

interface Deck {
  el: HTMLAudioElement
  track: Track | null
  blobUrl: string | null
}

const makeDeck = (): Deck => {
  const el = new Audio()
  el.crossOrigin = 'anonymous'
  el.preload = 'auto'
  return { el, track: null, blobUrl: null }
}
const decks: [Deck, Deck] = [makeDeck(), makeDeck()]
let active = 0
const deck = () => decks[active]
const spare = () => decks[1 - active]

let ctx: AudioContext | null = null
let master: GainNode | null = null
let analyser: AnalyserNode | null = null
let wave = new Float32Array(0)
let freq = new Uint8Array(0)

function wake() {
  if (isIOS) return
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'playback' })
    const mix = ctx.createGain()
    master = ctx.createGain()
    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.5
    mix.connect(master).connect(ctx.destination)
    mix.connect(analyser)
    wave = new Float32Array(analyser.fftSize)
    freq = new Uint8Array(analyser.frequencyBinCount)
    for (const d of decks) ctx.createMediaElementSource(d.el).connect(mix)
    applyVolume()
  }
  if (ctx.state === 'suspended') void ctx.resume()
}

function applyVolume() {
  const { volume, muted } = get()
  // Ears hear level roughly by powers, so the slider does too.
  const v = muted ? 0 : volume ** 2
  if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.015)
  else for (const d of decks) d.el.volume = v
  if (videoReady) videoReady.setVolume(muted ? 0 : volume * 100)
}

/** What the music is doing this instant. Everything here is 0..1. */
export const pulse = { loud: 0, bass: 0, bright: 0 }

function listen() {
  if (!analyser || !get().playing || deck().el.paused) {
    pulse.loud *= 0.9
    pulse.bass *= 0.9
    return
  }
  analyser.getFloatTimeDomainData(wave)
  let sum = 0
  for (const v of wave) sum += v * v
  const rms = Math.sqrt(sum / wave.length)
  analyser.getByteFrequencyData(freq)
  let bass = 0
  for (let i = 1; i < 8; i++) bass += freq[i]
  let weight = 0
  let total = 0
  for (let i = 1; i < freq.length; i++) {
    weight += Math.log2(i) * freq[i]
    total += freq[i]
  }
  pulse.loud = Math.min(1, Math.sqrt(rms) * 1.35)
  pulse.bass = bass / (7 * 255)
  pulse.bright = total ? Math.min(1, Math.max(0, weight / total / 10)) : 0
}

let pace = { id: '', bpm: 0 }

/**
 * A page is not allowed to read the sound of YouTube's player. For those songs the record
 * moves to the song's real tempo where the catalogue knows it, with invented dynamics that
 * are always the same for the same song.
 */
function imagine(track: Track) {
  const seed = hash(track.id)
  if (pace.id !== track.id) {
    const mine = (pace = { id: track.id, bpm: 88 + (seed % 48) })
    void tempo(track).then((bpm) => bpm > 40 && (mine.bpm = bpm), () => undefined)
  }
  const t = clock.time
  const wander = (rate: number, salt: number) => 0.5 + 0.5 * Math.sin(t * rate + ((seed >>> salt) % 97))
  const beat = (t * pace.bpm) / 60
  const kick = Math.exp(-(beat % 1) * 4.5)
  const bar = Math.exp(-(beat % 4) * 1.6)
  const section = 0.35 + 0.65 * (wander(0.071, 3) * 0.6 + wander(0.19, 9) * 0.4)
  const grain = Math.abs(Math.sin(t * 7.3 + seed)) * 0.5 + Math.abs(Math.sin(t * 11.9)) * 0.5
  pulse.loud = section * (0.45 + 0.3 * kick + 0.12 * bar + 0.25 * grain)
  pulse.bass = section * (0.3 + 0.5 * kick)
  pulse.bright = 0.4 + 0.3 * grain
}

/* --------------------------------------------------------------- decks */

async function sourceFor(track: Track): Promise<{ url: string; blob: boolean }> {
  if (track.source === 'file') return { url: await fileUrl(track), blob: true }
  if (track.src) return { url: track.src, blob: false }
  return { url: streamUrl(track), blob: false }
}

function empty(d: Deck) {
  d.el.pause()
  if (d.track) {
    d.el.removeAttribute('src')
    d.el.load()
  }
  if (d.blobUrl) URL.revokeObjectURL(d.blobUrl)
  d.blobUrl = null
  d.track = null
}

async function fill(d: Deck, track: Track) {
  empty(d)
  d.track = track
  const { url, blob } = await sourceFor(track)
  if (d.track !== track) {
    if (blob) URL.revokeObjectURL(url)
    return
  }
  if (blob) d.blobUrl = url
  d.el.src = url
}

/* --------------------------------------------------------------- video */

let videoReady: Awaited<ReturnType<typeof videoPlayer>> | null = null
/** Videos still to try for the current song. */
let untried: string[] = []
let trying = ''
const usesVideo = (t: Track | null | undefined) => t?.source === 'youtube' || t?.source === 'song'
const isVideo = () => usesVideo(currentTrack())

/** Where a seek is heading. The player reports the old position for a moment longer. */
let heading: { to: number; until: number } | null = null
let stall = 0

const videoEvents: VideoEvents = {
  onPlaying: () => {
    clearTimeout(stall)
    if (!isVideo()) return void videoReady?.stopVideo()
    failures = 0
    set({ playing: true, loading: false })
    run()
  },
  // `trying` is empty while the next song is looked up; the old video's events mean nothing then.
  onPaused: () => void (isVideo() && trying && set({ playing: false })),
  onBuffering: () => {
    if (!isVideo() || !trying) return
    set({ loading: true })
    clearTimeout(stall)
    const waitingOn = trying
    stall = window.setTimeout(() => {
      const { playing, loading } = get()
      if (playing && loading && trying === waitingOn) toast('YouTube stopped sending this song. Skip it, or try again in a while.')
    }, 15_000)
  },
  onEnded: () => void (isVideo() && trying && finished()),
  onError: () => {
    const track = currentTrack()
    if (!track || !trying || !isVideo()) return
    demoteVideo(track, trying)
    // Some labels only allow certain uploads outside YouTube. Another usually works.
    if (untried.length) playVideo(untried.shift()!, clock.time)
    else failed()
  },
  onBlocked: () => {
    if (!isVideo()) return
    set({ playing: false, loading: false })
    toast('Your browser blocked the sound. Press play again to allow it.')
  },
}

/* ------------------------------------------------------------ transport */

let ticket = 0
let failures = 0
let listened = 0
let lastTick = 0
let counted = false
/** Queue position whose video has been looked up ahead of time. */
let prepared = -1

const TIME_SLOT = 'ridge:time'

function playVideo(id: string, at: number) {
  trying = id
  videoReady?.loadVideoById({ videoId: id, startSeconds: at })
}

async function start(index: number, { at = 0 } = {}) {
  const track = get().queue[index]
  if (!track) return
  const mine = ++ticket
  wake()
  set({ index, playing: true, loading: true })
  clock.time = at
  clock.duration = track.duration
  listened = 0
  counted = false
  prepared = -1
  heading = null
  clearTimeout(stall)
  announce()
  openCut(track.id)
  void wear(artOf(track), track.artAlt)
  describe(track)
  run()
  void carryOn(index)

  if (usesVideo(track)) {
    decks.forEach(empty)
    untried = []
    trying = ''
    videoReady?.pauseVideo()
    try {
      const [ready, ids] = await Promise.all([videoPlayer(videoEvents), videosFor(track)])
      videoReady = ready
      if (mine !== ticket) return
      applyVolume()
      untried = ids.slice(1)
      playVideo(ids[0], at)
    } catch {
      if (mine === ticket) failed()
    }
    return
  }

  videoReady?.stopVideo()
  const from = deck()
  const to = spare()
  active = 1 - active
  from.el.pause()

  try {
    if (to.track?.id !== track.id || to.el.error) await fill(to, track)
    if (mine !== ticket) return
    to.track = track
    if (at || to.el.currentTime) to.el.currentTime = at
    await to.el.play()
    if (mine === ticket) empty(from)
  } catch (error) {
    if (mine !== ticket) return
    const name = (error as Error).name
    if (name === 'NotAllowedError') set({ playing: false, loading: false })
    else if (name !== 'AbortError' && !to.el.error) failed()
  }
}

function failed() {
  const track = currentTrack()
  failures++
  const more = get().index < get().queue.length - 1
  if (!more || failures >= 3) {
    set({ playing: false, loading: false })
    toast(
      navigator.onLine
        ? `${track?.title ?? 'This track'} would not play. YouTube may not have it, or is not answering.`
        : 'You are offline. Your own files still play.',
    )
    return
  }
  toast(`${track?.title ?? 'That track'} would not play, so it was skipped`)
  void start(get().index + 1)
}

function finished() {
  void saveCut()
  const { repeat, index, queue } = get()
  if (repeat === 'one') return void start(index)
  if (index < queue.length - 1) return void start(index + 1)
  if (repeat === 'all') return void start(0)
  set({ playing: false, loading: false })
  clock.time = 0
  announce()
}

const nextIndex = () => {
  const { index, queue, repeat } = get()
  if (repeat === 'one') return index
  if (index < queue.length - 1) return index + 1
  return repeat === 'all' ? 0 : -1
}

async function carryOn(index: number) {
  const { queue, repeat, carryOn: on } = get()
  const seed = queue[index]
  if (!on || repeat !== 'off' || index < queue.length - 2) return
  const known = new Set([...queue.map((t) => t.id), ...useLibrary.getState().heard.slice(0, 80).map((h) => h.id)])
  const more = await continueFrom(seed, known).catch(() => [])
  const now = get()
  if (now.queue !== queue || !more.length) return
  set({ queue: [...queue, ...more], carriedFrom: now.carriedFrom ?? queue.length })
}

for (const d of decks) {
  const mine = () => d === deck() && !isVideo()
  d.el.addEventListener('playing', () => {
    if (!mine()) return
    failures = 0
    set({ loading: false, playing: true })
    run()
  })
  d.el.addEventListener('waiting', () => mine() && set({ loading: true }))
  d.el.addEventListener('pause', () => {
    if (mine() && !d.el.ended && !get().loading) set({ playing: false })
  })
  d.el.addEventListener('ended', () => mine() && finished())
  d.el.addEventListener('error', () => {
    if (mine() && d.el.getAttribute('src')) failed()
    else if (d === spare()) d.track = null
  })
  // Keeps time moving in background tabs, where animation frames stop.
  d.el.addEventListener('timeupdate', () => mine() && tick())
}

function tick() {
  const s = get()
  const track = currentTrack(s)
  if (!track) return
  const video = usesVideo(track)
  const { el } = deck()
  if (video) {
    if (!videoReady) return
    // While the next song is looked up, the player still reports the last one.
    if (trying && !s.loading) {
      const told = videoReady.getCurrentTime() || clock.time
      if (heading && (Math.abs(told - heading.to) < 2 || performance.now() > heading.until)) heading = null
      if (!heading) clock.time = told
      clock.duration = videoReady.getDuration() || clock.duration
    }
  } else if (deck().track?.id === track.id && el.readyState > 0) {
    clock.time = el.currentTime
    if (Number.isFinite(el.duration) && el.duration > 0) clock.duration = el.duration
  }
  announce()

  const now = performance.now()
  if (s.playing && !s.loading) listened += Math.min(1.2, (now - lastTick) / 1000)
  lastTick = now

  if (!counted && listened > Math.min(20, (clock.duration || 40) / 2)) {
    counted = true
    useLibrary.getState().markHeard(track)
  }
  if (!s.playing || s.loading) return

  if (video) imagine(track)
  else listen()
  if ((video || analyser) && clock.duration) record(clock.time / clock.duration, pulse.loud, pulse.bright)

  const left = clock.duration - clock.time
  const upcoming = nextIndex()
  const next = s.queue[upcoming]
  if (!next || upcoming === s.index || !clock.duration || left > 25) return
  if (usesVideo(next)) {
    if (upcoming !== prepared) {
      prepared = upcoming
      void videosFor(next).catch(() => undefined)
    }
    return
  }
  if (spare().track?.id !== next.id && spare().el.paused) {
    void fill(spare(), next).catch(() => undefined)
  }
}

let frame = 0
function run() {
  if (frame) return
  const loop = () => {
    tick()
    frame = get().playing || pulse.bass > 0.004 ? requestAnimationFrame(loop) : 0
    if (!get().playing) listen()
  }
  frame = requestAnimationFrame(loop)
}

setInterval(() => {
  if (get().playing) {
    void saveCut()
    rememberTime()
  }
}, 8000)
const rememberTime = () => {
  try {
    localStorage.setItem(TIME_SLOT, String(clock.time))
  } catch {
    // Not being able to resume mid-song is fine.
  }
}
addEventListener('pagehide', () => {
  rememberTime()
  void saveCut()
})

/* -------------------------------------------------------------- actions */

const shuffle = <T,>(list: T[]) => {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export const player = {
  play(tracks: Track[], index = 0, { shuffled = false } = {}) {
    if (!tracks.length) return
    const order = shuffled ? shuffle(tracks) : tracks
    set({
      queue: order.slice(0, 1000),
      shuffled,
      ordered: shuffled ? tracks : null,
      carriedFrom: null,
    })
    failures = 0
    void start(shuffled ? 0 : index)
  },

  toggle() {
    const s = get()
    const track = currentTrack(s)
    if (!track) return
    if (usesVideo(track)) {
      if (s.playing && !trying) {
        ticket++
        return set({ playing: false, loading: false })
      }
      if (!videoReady || !trying) return void start(s.index, { at: clock.time })
      return s.playing ? videoReady.pauseVideo() : videoReady.playVideo()
    }
    const d = deck()
    if (d.track?.id !== track.id || d.el.error) return void start(s.index, { at: clock.time })
    if (s.playing) {
      set({ playing: false, loading: false })
      d.el.pause()
      empty(spare())
      rememberTime()
      void saveCut()
    } else {
      wake()
      set({ playing: true })
      d.el.play().catch(() => set({ playing: false }))
      run()
    }
  },

  next() {
    const { index, queue, repeat } = get()
    if (index < queue.length - 1) void start(index + 1)
    else if (repeat === 'all') void start(0)
  },
  previous() {
    if (clock.time > 4 || get().index === 0) player.seek(0)
    else void start(get().index - 1)
  },
  jump: (index: number) => void start(index),

  seek(time: number) {
    const track = currentTrack()
    if (!track) return
    const t = Math.min(Math.max(0, time), Math.max(0, (clock.duration || Infinity) - 0.25))
    clock.time = t
    if (usesVideo(track)) {
      heading = { to: t, until: performance.now() + 4000 }
      videoReady?.seekTo(t, true)
    } else if (deck().track?.id === track.id && deck().el.readyState > 0) deck().el.currentTime = t
    rememberTime()
    announce()
  },

  playNext(tracks: Track[]) {
    const { queue, index } = get()
    if (!queue.length) return player.play(tracks)
    set((s) => ({
      queue: queue.toSpliced(index + 1, 0, ...tracks),
      carriedFrom: s.carriedFrom && s.carriedFrom + tracks.length,
    }))
    toast(tracks.length === 1 ? `${tracks[0].title} plays next` : `${tracks.length} tracks play next`)
  },
  enqueue(tracks: Track[]) {
    const { queue, carriedFrom, index } = get()
    if (!queue.length) return player.play(tracks)
    // The listener's additions go before anything we lined up ourselves.
    const at = Math.max(index + 1, carriedFrom ?? queue.length)
    set({ queue: queue.toSpliced(at, 0, ...tracks), carriedFrom: carriedFrom === null ? null : at + tracks.length })
    toast(tracks.length === 1 ? `Added ${tracks[0].title} to the queue` : `Added ${tracks.length} tracks to the queue`)
  },
  dropFromQueue(at: number) {
    const { index, carriedFrom } = get()
    if (at === index) return
    set((s) => ({
      queue: s.queue.toSpliced(at, 1),
      index: at < index ? index - 1 : index,
      carriedFrom: carriedFrom !== null && at < carriedFrom ? carriedFrom - 1 : carriedFrom,
    }))
  },
  moveInQueue(from: number, to: number) {
    const { queue, index } = get()
    const track = queue[index]
    const moved = moveItem(queue, from, to)
    set({ queue: moved, index: from === index ? to : moved.indexOf(track) })
  },
  clearUpcoming: () => set((s) => ({ queue: s.queue.slice(0, s.index + 1), carriedFrom: null })),

  toggleShuffle() {
    const { shuffled, queue, index, ordered } = get()
    const track = queue[index]
    if (shuffled) {
      const back = ordered ?? queue
      set({ shuffled: false, ordered: null, queue: back, index: Math.max(0, back.findIndex((t) => t.id === track?.id)) })
    } else {
      set({ shuffled: true, ordered: queue, queue: [...queue.slice(0, index + 1), ...shuffle(queue.slice(index + 1))] })
    }
  },
  cycleRepeat: () => set((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })),

  setVolume(volume: number) {
    set({ volume: Math.min(1, Math.max(0, volume)), muted: false })
    applyVolume()
  },
  toggleMute() {
    set((s) => ({ muted: !s.muted }))
    applyVolume()
  },
  setCarryOn: (on: boolean) => set({ carryOn: on }),
}

/* ---------------------------------------------------------- system media */

function describe(track: Track) {
  document.title = `${track.title}, ${track.artist}`
  if (!('mediaSession' in navigator)) return
  const art = artOf(track)
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album?.title ?? '',
    artwork: art ? [{ src: art }] : [],
  })
}

if ('mediaSession' in navigator) {
  const on = (action: MediaSessionAction, run: (d: MediaSessionActionDetails) => void) => {
    try {
      navigator.mediaSession.setActionHandler(action, run)
    } catch {
      // Older browsers know fewer actions.
    }
  }
  on('play', () => !get().playing && player.toggle())
  on('pause', () => get().playing && player.toggle())
  on('nexttrack', player.next)
  on('previoustrack', player.previous)
  on('seekto', (d) => d.seekTime !== undefined && player.seek(d.seekTime))
  on('seekbackward', (d) => player.seek(clock.time - (d.seekOffset ?? 10)))
  on('seekforward', (d) => player.seek(clock.time + (d.seekOffset ?? 10)))
  usePlayer.subscribe((s) => {
    navigator.mediaSession.playbackState = s.playing ? 'playing' : 'paused'
  })
}

/** Puts the last session back on the deck, paused where it stopped. */
export function resume() {
  set({ playing: false, loading: false })
  const track = currentTrack()
  if (!track) return
  clock.time = Number(localStorage.getItem(TIME_SLOT)) || 0
  clock.duration = track.duration
  openCut(track.id)
  void wear(artOf(track), track.artAlt)
  announce()
}
