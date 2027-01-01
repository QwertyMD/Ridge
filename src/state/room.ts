import { create } from 'zustand'
import { localMap } from '../lib/cache'
import { paletteFrom, RESTING, type Palette } from '../lib/color'

/** The interface is lit by whatever is playing. */
interface Room {
  playing: Palette | null
  suggested: Palette | null
}

export const useRoom = create<Room>()(() => ({ playing: null, suggested: null }))

export const currentPalette = (s = useRoom.getState()): Palette => s.playing ?? s.suggested ?? RESTING

function paint(p: Palette) {
  const root = document.documentElement
  root.style.setProperty('--ground', p.ground)
  root.style.setProperty('--ink', p.ink)
  root.style.setProperty('--accent', p.accent)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.ground)
}
useRoom.subscribe((s) => paint(currentPalette(s)))
paint(currentPalette())

const images = new Map<string, Promise<HTMLImageElement>>()

/** Loads a cover so its pixels may be read, trying mirrors in turn. */
export function loadArt(art: string, alt: string[] = []): Promise<HTMLImageElement> {
  let p = images.get(art)
  if (!p) {
    p = [art, ...alt].reduce<Promise<HTMLImageElement>>(
      (chain, src) =>
        chain.catch(
          () =>
            new Promise((resolve, reject) => {
              const img = new Image()
              img.crossOrigin = 'anonymous'
              img.onload = () => resolve(img)
              img.onerror = () => reject(new Error('Cover did not load'))
              img.src = src
            }),
        ),
      Promise.reject(new Error('start')),
    )
    p.catch(() => images.delete(art))
    images.set(art, p)
    if (images.size > 120) images.delete(images.keys().next().value!)
  }
  return p
}

const palettes = localMap<Palette>('ridge:palettes', 250)
const blobPalettes = new Map<string, Palette>()
export async function paletteOf(art: string, alt?: string[]): Promise<Palette> {
  const isBlob = art.startsWith('blob:')
  const known = isBlob ? blobPalettes.get(art) : palettes.get(art)
  if (known) return known
  const img = await loadArt(art, alt)
  const size = 56
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, size, size)
  const palette = paletteFrom(ctx.getImageData(0, 0, size, size).data)
  if (isBlob) blobPalettes.set(art, palette)
  else palettes.set(art, palette)
  return palette
}

let wanted: string | null = null
export async function wear(art: string | null, alt?: string[]) {
  wanted = art
  if (!art) return useRoom.setState({ playing: RESTING })
  const p = await paletteOf(art, alt).catch(() => RESTING)
  if (wanted === art) useRoom.setState({ playing: p })
}

let suggestedArt: string | null = null
/** Colours the room while nothing has been played yet. */
export async function suggest(art: string | null, alt?: string[]) {
  suggestedArt = art
  if (!art) return
  const p = await paletteOf(art, alt).catch(() => null)
  if (suggestedArt === art) useRoom.setState({ suggested: p })
}
