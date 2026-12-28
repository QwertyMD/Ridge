/**
 * Geometry of the groove. Progress 0..1 runs from the rim inward, as on a real
 * record, in a disc of radius 1.
 */
export const TAU = Math.PI * 2
export const R_OUT = 0.965
export const R_IN = 0.4
export const R_LABEL = 0.34
export const MAX_TURNS = 40

/** Longer sides get more turns, within what the eye can still separate. */
export const turnsFor = (seconds: number) =>
  Math.round(Math.min(MAX_TURNS, Math.max(22, 18 + (seconds || 200) / 26)))

export const radiusAt = (p: number) => R_OUT + (R_IN - R_OUT) * p
export const angleAt = (p: number, turns: number) => TAU * turns * p

/** Rotation that puts progress `p` under a needle held at `needle` radians. */
export const rotationFor = (p: number, turns: number, needle: number) => needle - angleAt(p, turns)

/** Progress at a point on the disc, or null when the point is off the groove. */
export function progressAt(x: number, y: number, turns: number, rotation: number): number | null {
  const r = Math.hypot(x, y)
  if (r > R_OUT + 0.03 || r < R_IN - 0.02) return null
  const rough = ((R_OUT - r) / (R_OUT - R_IN)) * turns
  const local = (Math.atan2(y, x) - rotation) / TAU
  const frac = local - Math.floor(local)
  const turn = Math.round(rough - frac)
  return Math.min(1, Math.max(0, (turn + frac) / turns))
}
