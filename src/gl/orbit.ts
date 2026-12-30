import type { Palette } from '../lib/color'
import { TAU } from '../lib/spiral'

/** The canvas and the WebGL camera share a centre and radius in CSS pixels. */
export function orbitPose(w: number, h: number) {
  const narrow = w < 900
  const free = Math.max(140, h - (narrow ? 166 : 108))
  // Allow two radii for the longest folds, plus space for the title underneath.
  const size = Math.min(w * .22, (free - 76) * .225)
  return { x: w / 2, y: free * .45, size, tilt: 0, yaw: 0 }
}

const steps = 240
const samples = Array.from({ length: steps }, (_, i) => {
  const a = i / steps * TAU
  return { a, x: Math.cos(a), y: Math.sin(a) }
})

/** Bass expands the coils. Higher frequencies add tight folds around the rim. */
export function orbit(
  ctx: CanvasRenderingContext2D, w: number, h: number, time: number,
  bass: number, high: number, lift: number, palette: Palette,
) {
  const { x, y, size } = orbitPose(w, h)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(time * .13 + lift)
  ctx.globalCompositeOperation = 'lighter'
  const tint = ctx.createLinearGradient(-size, size, size, -size)
  tint.addColorStop(0, palette.accent)
  tint.addColorStop(.52, palette.ink)
  tint.addColorStop(1, palette.second)
  const bloom = ctx.createRadialGradient(0, 0, size * .9, 0, 0, size * 2.35)
  bloom.addColorStop(0, palette.accent)
  bloom.addColorStop(.54, palette.second)
  bloom.addColorStop(1, 'transparent')
  ctx.globalAlpha = .09 + bass * .09
  ctx.fillStyle = bloom
  ctx.fillRect(-3 * size, -3 * size, 6 * size, 6 * size)
  ctx.strokeStyle = tint
  ctx.lineWidth = .9
  const motion = time * .7
  for (let n = 0; n < 54; n++) {
    const t = n / 53
    const twist = t * 4 + motion
    const depth = Math.sin(Math.PI * t)
    ctx.globalAlpha = .065 + depth * .24
    ctx.beginPath()
    for (const { a, x, y } of samples) {
      const crest = Math.sin(a * 3 - twist) + .52 * Math.cos(a * 5 + twist * 1.4)
      const detail = Math.sin(12 * a + 4 * twist) * Math.cos(7 * a - motion)
      const r = size * (1.07 + t * .64 + bass * .17 + depth * (
        (.19 + bass * .22) * crest + (.04 + high * .14) * detail + .08 * Math.sin(a * 2 + 3 * twist)
      ))
      ctx.lineTo(r * x, r * y)
    }
    ctx.closePath()
    ctx.stroke()
  }

  // The inner scale holds still relative to the coils as they turn.
  ctx.lineWidth = 1.5
  ctx.globalAlpha = .72
  ctx.beginPath()
  for (const { a, x, y } of samples) {
    const length = .02 + (.05 + bass * .12) * (.5 + .5 * Math.cos(a * 8 + motion * 3)) ** 2
    ctx.moveTo(size * 1.04 * x, size * 1.04 * y)
    ctx.lineTo(size * (1.04 + length) * x, size * (1.04 + length) * y)
  }
  ctx.stroke()
  ctx.restore()
}
