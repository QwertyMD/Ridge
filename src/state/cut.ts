import { db } from './db'

/**
 * A cut is the shape drawn into the record while a track plays: height and brightness
 * per slice of time. Skipped passages stay blank. Files are measured; for YouTube, whose
 * sound a page may not read, player.ts invents a shape in the song's tempo.
 */
export const BINS = 4096
const LOUD = 0
const BRIGHT = 1
const HEARD = 2

type Bins = Uint8Array<ArrayBuffer>

const blank = (): Bins => new Uint8Array(BINS * 4)
const held = new Map<string, Bins>()
const loads = new Map<string, Promise<Bins | null>>()

export const cut = {
  id: null as string | null,
  bins: blank(),
  /** Goes up whenever `bins` changes, so drawings know when to refresh. */
  version: 0,
}

let lastBin = -1
let dirty = false

function load(id: string): Promise<Bins | null> {
  let p = loads.get(id)
  if (!p) {
    p = db()
      .then((d) => d.get('cuts', id))
      .then((row) => {
        if (row && !held.has(id)) held.set(id, row.bins)
        return held.get(id) ?? null
      })
      .catch(() => null)
    loads.set(id, p)
  }
  return p
}

export function openCut(id: string) {
  if (cut.id === id) return
  void saveCut()
  cut.id = id
  cut.bins = held.get(id) ?? blank()
  cut.version++
  lastBin = -1
  if (!held.has(id)) {
    void load(id).then((bins) => {
      if (!bins || cut.id !== id) return
      // Anything recorded while the stored cut was loading wins over the stored slice.
      const live = cut.bins
      const merged = bins.slice()
      for (let i = 0; i < BINS; i++) {
        if (live[i * 4 + HEARD]) merged.set(live.subarray(i * 4, i * 4 + 4), i * 4)
      }
      cut.bins = merged
      cut.version++
    })
  }
}

export function record(progress: number, loud: number, bright: number) {
  if (!cut.id || !(progress >= 0 && progress <= 1)) return
  const bin = Math.min(BINS - 1, Math.floor(progress * BINS))
  // Bridge the small gaps between frames, but never a seek.
  const from = lastBin >= 0 && bin > lastBin && bin - lastBin < 28 ? lastBin + 1 : bin
  const l = Math.round(Math.min(1, loud) * 255)
  const b = Math.round(Math.min(1, bright) * 255)
  for (let i = from; i <= bin; i++) {
    const o = i * 4
    const fresh = bin !== lastBin
    cut.bins[o + LOUD] = fresh ? l : Math.max(cut.bins[o + LOUD], l)
    cut.bins[o + BRIGHT] = b
    cut.bins[o + HEARD] = 255
    cut.bins[o + 3] = 255
  }
  lastBin = bin
  dirty = true
  cut.version++
}

export async function saveCut() {
  if (!dirty || !cut.id) return
  dirty = false
  const { id, bins } = cut
  held.set(id, bins)
  loads.set(id, Promise.resolve(bins))
  try {
    await (await db()).put('cuts', { id, bins: bins.slice() })
  } catch {
    // Private windows may refuse storage. The cut still lives for this visit.
  }
}

/** Spreads this track's own dynamics over the full height, so quiet masters still have hills. */
export function relief(bins: Bins, out: Bins = new Uint8Array(bins.length)): Bins {
  const heard: number[] = []
  for (let i = 0; i < bins.length; i += 4) if (bins[i + HEARD]) heard.push(bins[i])
  if (!heard.length) return out.fill(0)
  heard.sort((a, b) => a - b)
  const lo = heard[Math.floor(heard.length * 0.05)]
  const hi = Math.max(heard[Math.floor(heard.length * 0.98)], lo + 24)
  for (let i = 0; i < bins.length; i += 4) {
    const v = bins[i + HEARD] ? Math.min(1, Math.max(0, (bins[i] - lo) / (hi - lo))) : 0
    out[i] = Math.round((bins[i + HEARD] ? 0.06 + 0.94 * v ** 1.4 : 0) * 255)
    out[i + 1] = bins[i + 1]
    out[i + 2] = bins[i + 2]
    out[i + 3] = 255
  }
  return out
}
