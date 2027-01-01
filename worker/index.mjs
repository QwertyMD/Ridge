import { handleApi } from '../server/api.mjs'

const NORM_PARAMS = new Set(['q', 'title', 'artist'])

function cacheKey(request) {
  const url = new URL(request.url)
  const params = [...url.searchParams.entries()]
    .map(([k, v]) => [k, NORM_PARAMS.has(k) ? v.trim().toLowerCase().replace(/\s+/g, ' ') : v])
    .sort(([a], [b]) => a.localeCompare(b))
  url.search = new URLSearchParams(params).toString()
  return new Request(url.toString(), { method: 'GET' })
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      if (request.method !== 'GET') return handleApi(request, env)
      const cache = caches.default
      const key = cacheKey(request)
      const hit = await cache.match(key)
      if (hit) return hit
      const response = await handleApi(request, env)
      if (response && response.status === 200) ctx.waitUntil(cache.put(key, response.clone()))
      return response
    }
    return env.ASSETS.fetch(request)
  },
}
