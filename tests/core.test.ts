import { describe, expect, it } from 'vitest'
import { orbitPose } from '../src/gl/orbit'
import { contrast, paletteFrom, RESTING } from '../src/lib/color'
import { clockTime } from '../src/lib/format'
import { angleAt, progressAt, radiusAt, rotationFor, turnsFor } from '../src/lib/spiral'
import { parseLrc, searchTerms } from '../src/sources/lyrics'
import { rank } from '../server/match.mjs'
import { videoIdIn } from '../src/sources/youtube'

const image = (...blocks: [number, number, number, number][]) =>
  new Uint8ClampedArray(blocks.flatMap(([r, g, b, n]) => Array.from({ length: n }, () => [r, g, b, 255]).flat()))

describe('visualizer layout', () => {
  it.each([[320, 630, 166], [390, 844, 166], [960, 610, 108], [1440, 900, 108]])(
    'centres the record and leaves room for the title at %i × %i', (width, height, bar) => {
      const { x, y, size } = orbitPose(width, height)
      expect(x).toBe(width / 2)
      expect(size).toBeGreaterThan(60)
      expect(y - 2 * size).toBeGreaterThan(0)
      expect(y + 2 * size).toBeLessThan(height - bar - 70)
    },
  )
})

describe('palette', () => {
  it('stays dark and readable for any cover', () => {
    let seed = 7
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let i = 0; i < 250; i++) {
      const cover = image(
        ...Array.from({ length: 5 }, () => [rnd() * 255, rnd() * 255, rnd() * 255, 5 + Math.floor(rnd() * 60)] as [number, number, number, number]),
      )
      const p = paletteFrom(cover)
      expect(contrast(p.ground, p.ink)).toBeGreaterThanOrEqual(12)
      expect(contrast(p.ground, p.accent)).toBeGreaterThanOrEqual(7)
      expect(contrast(p.ground, '#ffffff')).toBeGreaterThan(17)
    }
  })
  it('handles black, white and transparent covers', () => {
    for (const c of [image([0, 0, 0, 100]), image([255, 255, 255, 100])]) {
      const p = paletteFrom(c)
      expect(contrast(p.ground, p.ink)).toBeGreaterThanOrEqual(7)
    }
    expect(paletteFrom(new Uint8ClampedArray(400))).toEqual(RESTING)
  })
  it('prefers the colourful part over a grey background', () => {
    const { accent } = paletteFrom(image([128, 128, 128, 60], [30, 60, 200, 40]))
    const [r, , b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16))
    expect(b).toBeGreaterThan(r + 40)
  })
})

describe('groove', () => {
  it('finds the moment under a point on the disc', () => {
    for (const seconds of [90, 215, 1800]) {
      const turns = turnsFor(seconds)
      for (const at of [0.002, 0.13, 0.5, 0.77, 0.995]) {
        for (const playhead of [0, 0.31, 0.9]) {
          const rot = rotationFor(playhead, turns, 2)
          const a = angleAt(at, turns) + rot
          const r = radiusAt(at)
          expect(progressAt(r * Math.cos(a), r * Math.sin(a), turns, rot)).toBeCloseTo(at, 4)
        }
      }
    }
  })
  it('ignores the label and the table', () => {
    expect(progressAt(0.1, 0, 20, 0)).toBeNull()
    expect(progressAt(1.2, 0, 20, 0)).toBeNull()
  })
})

describe('sources', () => {
  it('matches the original song, not a variant of it', () => {
    const wanted = { title: 'Blinding Lights', artist: 'The Weeknd', duration: 200 }
    const found = [
      { id: 'a', title: 'Blinding Lights (Slowed + Reverb)', artist: 'The Weeknd', duration: 240 },
      { id: 'b', title: 'Blinding Lights (Remix)', artist: 'The Weeknd, Rosalia', duration: 217 },
      { id: 'c', title: 'Blinding Lights', artist: 'Karaoke Kings', duration: 201 },
      { id: 'd', title: 'Blinding Lights', artist: 'The Weeknd', duration: 202 },
      { id: 'd', title: 'Blinding Lights', artist: 'The Weeknd', duration: 202 },
      { id: 'e', title: 'Something Else', artist: 'Nobody', duration: 100 },
    ]
    const ids = rank(wanted, found).map((r) => r.id)
    expect(ids[0]).toBe('d')
    expect(ids.filter((x) => x === 'd')).toHaveLength(1)
    expect(ids).not.toContain('e')
    expect(rank({ ...wanted, title: 'Blinding Lights (Remix)', duration: 217 }, found)[0].id).toBe('b')
  })
  it('matches YouTube Data API upload titles with channel names', () => {
    const wanted = { title: 'Instant Crush', artist: 'Daft Punk', duration: 337 }
    const found = [{ id: 'a5uQMwRMHcs', title: 'Daft Punk - Instant Crush (Official Video) ft. Julian Casablancas', artist: 'DaftPunkVEVO', duration: 0 }]
    expect(rank(wanted, found)[0]?.id).toBe('a5uQMwRMHcs')
  })
  it('matches names in other scripts and with accents', () => {
    expect(rank({ title: 'Déjà Vu', artist: 'Beyoncé', duration: 240 }, [{ id: 'x', title: 'Deja Vu', artist: 'Beyonce', duration: 241 }])).toHaveLength(1)
    expect(rank({ title: 'रेशम', artist: 'सुर', duration: 0 }, [{ id: 'y', title: 'रेशम', artist: 'सुर', duration: 0 }])).toHaveLength(1)
  })
  it('reads synced lyrics, including repeated lines', () => {
    expect(parseLrc('[ar: X]\n[00:10.50]b\n[00:01.00][01:02.00]a')).toEqual([
      { at: 1, text: 'a' }, { at: 10.5, text: 'b' }, { at: 62, text: 'a' },
    ])
  })
  it('cleans upload titles before looking up lyrics', () => {
    expect(searchTerms({ artist: 'Label', title: 'Singer - Song (Official Video) [Free DL]' })).toEqual({ artist: 'Singer', title: 'Song' })
    expect(searchTerms({ artist: 'Me', title: 'Song (feat. You)' })).toEqual({ artist: 'Me', title: 'Song (feat. You)' })
  })
  it('recognises YouTube links and nothing else', () => {
    const id = 'dQw4w9WgXcQ'
    for (const u of [`https://youtu.be/${id}?si=1`, `https://www.youtube.com/watch?v=${id}&t=4`, `https://music.youtube.com/watch?v=${id}`, `https://m.youtube.com/shorts/${id}`]) {
      expect(videoIdIn(u)).toBe(id)
    }
    for (const u of ['daft punk', 'https://example.com/watch?v=' + id, 'https://youtube.com/watch?v=short']) expect(videoIdIn(u)).toBeNull()
  })
})

describe('format', () => {
  it('writes times', () => {
    expect([clockTime(5), clockTime(3605), clockTime(NaN)]).toEqual(['0:05', '1:00:05', '0:00'])
  })
})
