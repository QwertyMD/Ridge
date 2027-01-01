import { Innertube } from 'youtubei.js'
import { rank } from './match.mjs'

/**
 * Two things a browser may not do itself, because neither service allows other origins:
 *   /api/catalogue/*  songs, albums, artists, charts and covers, from Deezer's public API
 *   /api/match        which YouTube video holds a given song
 *   /api/youtube      YouTube Music search, for what Deezer does not list
 * No audio passes through here. The page plays videos in YouTube's own player.
 */

const HOUR = 3600_000
const store = new Map()
const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ')

async function remember(key, ttl, load) {
  const hit = store.get(key)
  if (hit && Date.now() - hit.at < ttl) {
    store.delete(key)
    store.set(key, hit)
    return hit.value
  }
  const value = await load()
  store.delete(key)
  store.set(key, { at: Date.now(), value })
  while (store.size > 3000) store.delete(store.keys().next().value)
  return value
}

class Refusal extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const CATALOGUE = [
  /^search(\/(artist|album|playlist))?$/,
  /^chart\/\d+\/(tracks|albums|playlists|artists)$/,
  /^genre$/,
  /^(track|album|playlist|artist)\/\d+$/,
  /^(album|playlist)\/\d+\/tracks$/,
  /^artist\/\d+\/(top|albums|related|radio)$/,
]

async function catalogue(path, query) {
  if (!CATALOGUE.some((r) => r.test(path))) throw new Refusal(404, 'Unknown catalogue path')
  const params = new URLSearchParams()
  for (const k of ['q', 'limit', 'index']) if (query.has(k)) params.set(k, query.get(k).slice(0, 200))
  const keyParams = new URLSearchParams(params)
  if (keyParams.has('q')) keyParams.set('q', norm(keyParams.get('q')))
  const url = `https://api.deezer.com/${path}?${params}`
  const ttl = /^(track|album)\//.test(path) ? 24 * HOUR : HOUR
  return remember(`cat ${path}?${keyParams}`, ttl, async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000) })
      const body = res.ok ? await res.json() : { error: { code: res.status } }
      if (!body.error) return body
      // 4 is Deezer's "too many requests", counted over five seconds.
      if (body.error.code === 4 && attempt < 3) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)))
        continue
      }
      throw new Refusal(body.error.code === 800 ? 404 : 502, 'Deezer did not answer')
    }
  })
}

let session = null
const youtube = () => {
  session ??= Innertube.create({
    retrieve_player: false,
    fetch: (input, init) => fetch(input, init),
  }).catch((error) => {
    session = null
    throw error
  })
  return session
}

const shape = (s) => ({
  id: s.id,
  title: s.title ?? '',
  artist: (s.artists ?? s.authors ?? []).map((a) => a.name).join(', '),
  duration: s.duration?.seconds ?? 0,
})

async function musicSearch(q, type) {
  const found = await (await youtube()).music.search(q, { type })
  const shelf = type === 'song' ? found.songs : found.videos
  return (shelf?.contents ?? []).filter((s) => s.id).map(shape)
}

/** Google's documented search. Needs a key and allows about 100 searches a day. */
async function officialSearch(q, env) {
  const key = env?.YOUTUBE_API_KEY ?? (typeof process !== 'undefined' ? process.env?.YOUTUBE_API_KEY : undefined)
  if (!key) return []
  const params = new URLSearchParams({
    part: 'snippet', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', maxResults: '8', q, key,
  })
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal: AbortSignal.timeout(10_000) })
  if (!res.ok) return []
  const { items } = await res.json()
  return items.map((i) => ({
    id: i.id.videoId, title: i.snippet.title, artist: i.snippet.channelTitle.replace(/ - Topic$/, ''), duration: 0,
  }))
}

async function match(query, env) {
  const wanted = {
    title: (query.get('title') ?? '').slice(0, 200),
    artist: (query.get('artist') ?? '').slice(0, 200),
    duration: Number(query.get('duration')) || 0,
  }
  if (!wanted.title) throw new Refusal(400, 'A title is required')
  const q = `${wanted.title} ${wanted.artist}`
  return remember(`match ${norm(wanted.title)} ${norm(wanted.artist)} ${wanted.duration}`, 24 * HOUR, async () => {
    const [songs, videos] = await Promise.allSettled([musicSearch(q, 'song'), musicSearch(q, 'video')])
    let all = [songs, videos].flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    if (!all.length) all = await officialSearch(q, env)
    if (!all.length && songs.status === 'rejected') throw new Refusal(502, 'YouTube search did not answer')
    const best = rank(wanted, all)
    if (!best.length) throw new Refusal(404, 'Not on YouTube')
    return best
  })
}

async function youtubeResults(query, env) {
  const q = (query.get('q') ?? '').trim().slice(0, 200)
  if (!q) return []
  return remember(`yt ${norm(q)}`, 4 * HOUR, async () => {
    const [songs, videos] = await Promise.allSettled([musicSearch(q, 'song'), musicSearch(q, 'video')])
    const all = [
      ...(songs.status === 'fulfilled' ? songs.value.slice(0, 12) : []),
      ...(videos.status === 'fulfilled' ? videos.value.slice(0, 8) : []),
    ]
    if (all.length) return all
    const official = await officialSearch(q, env)
    if (official.length) return official
    if (songs.status === 'rejected' && videos.status === 'rejected') throw new Refusal(502, 'YouTube search did not answer')
    return []
  })
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type',
}

function cacheControl(path) {
  if (path === 'match') return 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'
  if (path === 'youtube') return 'public, max-age=3600, s-maxage=14400, stale-while-revalidate=3600'
  if (path.startsWith('catalogue/track/') || path.startsWith('catalogue/album/')) {
    return 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=3600'
  }
  if (path.startsWith('catalogue/artist/') || path.startsWith('catalogue/playlist/') || path === 'catalogue/genre') {
    return 'public, max-age=3600, s-maxage=7200, stale-while-revalidate=3600'
  }
  return 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=1800'
}

/** Web-standard handler for Cloudflare Workers and Node. Returns Response or null for non-API paths. */
export async function handleApi(request, env) {
  const url = new URL(request.url)
  if (!url.pathname.startsWith('/api/')) return null
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const path = url.pathname.slice(5)
  let status = 200
  let body
  try {
    if (request.method !== 'GET') throw new Refusal(405, 'Only GET')
    if (path.startsWith('catalogue/')) body = await catalogue(path.slice(10), url.searchParams)
    else if (path === 'match') body = await match(url.searchParams, env)
    else if (path === 'youtube') body = await youtubeResults(url.searchParams, env)
    else throw new Refusal(404, 'Nothing here')
  } catch (error) {
    status = error.status ?? 502
    body = { error: error.status ? error.message : 'The music service did not answer' }
    if (!error.status) console.error(`${path}: ${error.message}`)
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'content-type': 'application/json',
      'cache-control': status === 200 ? cacheControl(path) : 'no-store',
    },
  })
}

/** Answers `/api/*` and returns true, or returns false for anything else. */
export async function api(req, res) {
  const url = new URL(req.url, 'http://local')
  if (!url.pathname.startsWith('/api/')) return false
  const response = await handleApi(new Request(url, { method: req.method, headers: req.headers }))
  const headers = Object.fromEntries(response.headers.entries())
  res.writeHead(response.status, headers)
  res.end(await response.text())
  return true
}
