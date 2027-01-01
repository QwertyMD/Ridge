import { afterEach, describe, expect, it, vi } from 'vitest'
import { orbitPose } from '../src/gl/orbit'
import { cached, localMap, normKey } from '../src/lib/cache'
import { contrast, paletteFrom, RESTING } from '../src/lib/color'
import { clockTime } from '../src/lib/format'
import { angleAt, progressAt, radiusAt, rotationFor, turnsFor } from '../src/lib/spiral'
import { parseLrc, searchTerms } from '../src/sources/lyrics'
import { handleApi } from '../server/api.mjs'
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

describe('cache', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('normalizes cache keys', () => {
    expect(normKey('  Daft   Punk\tLive  ')).toBe('daft punk live')
  })

  it('deduplicates concurrent loads, honors ttl/emptyTtl, skips failures, and falls back to stale values', async () => {
    vi.useFakeTimers()
    let calls = 0
    const loader = () => new Promise<string>((resolve) => setTimeout(() => resolve(`v${++calls}`), 10))
    const p1 = cached('t:dedup', loader, 1000)
    const p2 = cached('t:dedup', loader, 1000)
    await vi.advanceTimersByTimeAsync(10)
    expect(await Promise.all([p1, p2])).toEqual(['v1', 'v1'])
    expect(calls).toBe(1)

    // Within TTL: hits memory
    expect(await cached('t:dedup', loader, 1000)).toBe('v1')
    expect(calls).toBe(1)

    // Expired + failure with fallback: true returns stale value
    await vi.advanceTimersByTimeAsync(1001)
    expect(await cached('t:dedup', () => Promise.reject(new Error('offline')), { ttl: 1000, fallback: true })).toBe('v1')

    // Expired + success reloads fresh value
    await vi.advanceTimersByTimeAsync(61_000)
    const p3 = cached('t:dedup', loader, 1000)
    await vi.advanceTimersByTimeAsync(10)
    expect(await p3).toBe('v2')
    expect(calls).toBe(2)

    // emptyTtl for null
    let nullCalls = 0
    const loadNull = async () => {
      nullCalls++
      return null as string | null
    }
    expect(await cached('t:null', loadNull, { ttl: 5000, emptyTtl: 100 })).toBeNull()
    expect(await cached('t:null', loadNull, { ttl: 5000, emptyTtl: 100 })).toBeNull()
    expect(nullCalls).toBe(1)
    await vi.advanceTimersByTimeAsync(101)
    expect(await cached('t:null', loadNull, { ttl: 5000, emptyTtl: 100 })).toBeNull()
    expect(nullCalls).toBe(2)

    // Rejected promise is not cached
    let errCalls = 0
    const flaky = async () => {
      if (++errCalls === 1) throw new Error('boom')
      return 'ok'
    }
    await expect(cached('t:err', flaky, 1000)).rejects.toThrow('boom')
    expect(await cached('t:err', flaky, 1000)).toBe('ok')
    expect(errCalls).toBe(2)
  })

  it('bounds localMap with LRU eviction and survives missing or throwing storage', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v)
      },
    })
    const m = localMap<number>('test:lru', 2)
    m.set('a', 1)
    m.set('b', 2)
    expect(m.get('a')).toBe(1)
    m.set('c', 3)
    expect(m.has('b')).toBe(false)
    expect(m.get('a')).toBe(1)
    expect(m.get('c')).toBe(3)
    expect(JSON.parse(store.get('test:lru')!)).toEqual({ a: 1, c: 3 })

    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
    })
    const safe = localMap<number>('test:blocked', 2)
    safe.set('x', 9)
    expect(safe.get('x')).toBe(9)
  })

  it('sets route-specific Cache-Control and normalizes cached API queries', async () => {
    const opts = await handleApi(new Request('http://local/api/catalogue/track/1', { method: 'OPTIONS' }))
    expect(opts?.status).toBe(204)

    const notAllowed = await handleApi(new Request('http://local/api/catalogue/track/1', { method: 'POST' }))
    expect(notAllowed?.status).toBe(405)
    expect(notAllowed?.headers.get('cache-control')).toBe('no-store')

    const missing = await handleApi(new Request('http://local/api/nope'))
    expect(missing?.status).toBe(404)
    expect(missing?.headers.get('cache-control')).toBe('no-store')

    const fetchMock = vi.fn(async (url: string) =>
      new Response(JSON.stringify({ ok: true, url }), { status: 200, headers: { 'content-type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const track = await handleApi(new Request('http://local/api/catalogue/track/1'))
    expect(track?.status).toBe(200)
    expect(track?.headers.get('cache-control')).toBe('public, max-age=86400, s-maxage=86400, stale-while-revalidate=3600')

    const chart = await handleApi(new Request('http://local/api/catalogue/chart/0/tracks?limit=5'))
    expect(chart?.status).toBe(200)
    expect(chart?.headers.get('cache-control')).toBe('public, max-age=1800, s-maxage=3600, stale-while-revalidate=1800')

    const s1 = await handleApi(new Request('http://local/api/catalogue/search?q=Daft+Punk&limit=5'))
    const s2 = await handleApi(new Request('http://local/api/catalogue/search?q=%20daft%20%20punk%20&limit=5'))
    expect(s1?.status).toBe(200)
    expect(s2?.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
