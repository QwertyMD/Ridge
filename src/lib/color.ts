/** Turns the pixels of a cover into the light the dark interface is lit by. */

export interface Palette {
  ground: string
  ink: string
  accent: string
  /** A companion to the accent, for the record only. */
  second: string
}

type Lab = [number, number, number]
type Lch = [number, number, number]

/** What the room looks like before any music has coloured it. */
export const RESTING: Palette = { ground: '#0b0c0f', ink: '#f3f4f6', accent: '#8db8ff', second: '#ff9c7d' }

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

export function rgbToLab(r: number, g: number, b: number): Lab {
  const [lr, lg, lb] = [toLinear(r / 255), toLinear(g / 255), toLinear(b / 255)]
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

const labToLch = ([L, a, b]: Lab): Lch => [L, Math.hypot(a, b), Math.atan2(b, a)]

function lchToLinear([L, C, h]: Lch): [number, number, number] {
  const a = C * Math.cos(h)
  const b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

/** Gamut-maps by giving up chroma, so hue and lightness survive. */
export function lchToHex([L, C, h]: Lch): string {
  let chroma = C
  let rgb = lchToLinear([L, chroma, h])
  while (chroma > 0.002 && rgb.some((v) => v < -0.001 || v > 1.001)) {
    chroma *= 0.94
    rgb = lchToLinear([L, chroma, h])
  }
  return (
    '#' +
    rgb
      .map((v) =>
        Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const luminance = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map((v) => toLinear(v / 255))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

const hueGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % (2 * Math.PI)
  return d > Math.PI ? 2 * Math.PI - d : d
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

interface Cluster {
  lch: Lch
  weight: number
}

function cluster(points: Lab[], k = 6): Cluster[] {
  // Seed evenly through the lightness range so the result is the same every time.
  const sorted = [...points].sort((a, b) => a[0] - b[0])
  let centres = Array.from(
    { length: k },
    (_, i) => [...sorted[Math.floor(((i + 0.5) / k) * sorted.length)]] as Lab,
  )
  const counts = new Array<number>(k).fill(0)
  for (let round = 0; round < 10; round++) {
    const sums = centres.map(() => [0, 0, 0])
    counts.fill(0)
    for (const p of points) {
      let best = 0
      let bestD = Infinity
      for (let i = 0; i < k; i++) {
        const c = centres[i]
        const d = (p[0] - c[0]) ** 2 * 0.6 + (p[1] - c[1]) ** 2 * 3 + (p[2] - c[2]) ** 2 * 3
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
      counts[best]++
      for (let j = 0; j < 3; j++) sums[best][j] += p[j]
    }
    centres = centres.map((c, i) => (counts[i] ? (sums[i].map((v) => v / counts[i]) as Lab) : c))
  }
  return centres
    .map((c, i) => ({ lch: labToLch(c), weight: counts[i] / points.length }))
    .filter((c) => c.weight > 0.004)
}

/** Moves lightness toward `toward` until the colour separates from the ground. */
function separate(lch: Lch, ground: string, ratio: number, toward: 0 | 1): string {
  let [L] = lch
  const [, C, h] = lch
  let hex = lchToHex([L, C, h])
  while (contrast(hex, ground) < ratio && L > 0.02 && L < 0.99) {
    L += toward ? 0.02 : -0.02
    hex = lchToHex([clamp(L, 0, 1), C, h])
  }
  return hex
}

/** `pixels` is RGBA, as ImageData gives it. */
export function paletteFrom(pixels: Uint8ClampedArray): Palette {
  const points: Lab[] = []
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] > 127) points.push(rgbToLab(pixels[i], pixels[i + 1], pixels[i + 2]))
  }
  if (points.length < 12) return RESTING

  const vivid = cluster(points)
    .map((c) => ({ ...c, s: c.weight ** 0.45 * Math.min(c.lch[1], 0.2) * (0.4 + Math.min(c.lch[0], 0.75)) }))
    .sort((a, b) => b.s - a.s)
  const [, C, h] = vivid[0].lch
  // A black and white cover stays black and white.
  const grey = C < 0.03
  const ground = lchToHex([0.145, grey ? 0 : 0.014, h])
  const rival = vivid.find((c) => c.lch[1] > 0.04 && hueGap(c.lch[2], h) > 0.55)
  return {
    ground,
    ink: lchToHex([0.965, grey ? 0 : 0.008, h]),
    accent: separate([0.78, grey ? 0 : clamp(C * 1.25, 0.09, 0.17), h], ground, 7, 1),
    second: separate(
      rival ? [0.68, clamp(rival.lch[1] * 1.25, 0.09, 0.19), rival.lch[2]] : [0.62, grey ? 0 : 0.12, h + 0.9], ground, 4.5, 1,
    ),
  }
}
