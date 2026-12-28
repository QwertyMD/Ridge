/** Chooses which YouTube Music result is really the wanted song. */

const plain = (text) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[([](?:feat|ft|with|from|official|audio|video|visuali[sz]er|lyric|hd|4k|remaster|out now)\b[^)\]]*[)\]]/g, ' ')
    .replace(/\b(?:feat|ft)\.? .*$/, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const words = (text) => new Set(plain(text).split(' ').filter(Boolean))

const overlap = (a, b) => {
  const [x, y] = [words(a), words(b)]
  if (!x.size || !y.size) return 0
  let shared = 0
  for (const w of x) if (y.has(w)) shared++
  return shared / Math.max(x.size, y.size)
}

/** Versions nobody wants unless they asked for them. */
const VARIANTS = [
  'live', 'remix', 'karaoke', 'cover', 'instrumental', 'acoustic', 'slowed', 'reverb', 'sped', 'nightcore', 'tribute',
  '8d', 'demo', 'reaction', 'lyrics',
]

export function score(wanted, found) {
  const parts = found.title.split(/\s+[-–—]\s+/)
  const [foundArtist, foundTitle] = parts.length === 2 ? [parts[0], parts[1]] : [found.artist, found.title]
  const title = Math.max(overlap(wanted.title, found.title), overlap(wanted.title, foundTitle))
  const artist = Math.max(
    overlap(wanted.artist, found.artist),
    overlap(wanted.artist, found.artist.split(',')[0]),
    overlap(wanted.artist, foundArtist),
  )
  let s = title * 4 + artist * 3
  if (wanted.duration && found.duration) {
    const off = Math.abs(wanted.duration - found.duration)
    s += off <= 3 ? 2 : off <= 8 ? 1 : off > 30 ? -2 : 0
  }
  const asked = words(wanted.title)
  const got = new Set([...found.title.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)].map((m) => m[0]))
  for (const v of VARIANTS) if (got.has(v) !== asked.has(v)) s -= 2
  return s
}

/**
 * Best first. Keeps spares, because some videos refuse to play outside YouTube.
 * @typedef {{ id: string, title: string, artist: string, duration: number }} Found
 * @param {Omit<Found, 'id'>} wanted
 * @param {Found[]} results
 * @returns {(Found & { score: number })[]}
 */
export function rank(wanted, results) {
  const seen = new Set()
  return results
    .filter((r) => r.id && !seen.has(r.id) && seen.add(r.id))
    .map((r) => ({ ...r, score: score(wanted, r) }))
    .filter((r) => r.score >= 2.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
}
