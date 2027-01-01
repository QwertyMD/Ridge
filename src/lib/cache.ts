import { useEffect, useState } from 'react'
import { db, type CacheRow } from '../state/db'

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

export const normKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

export interface CacheOptions {
  ttl?: number
  persist?: boolean
  /** Separate TTL when resolved value is null or an empty array. */
  emptyTtl?: number
  /** Serve expired persisted value if network reload fails. Defaults to true when persist is true. */
  fallback?: boolean
}

const MAX_MEMORY = 500
const MAX_PERSISTED = 400
const PRUNE_EVERY = 20

interface Entry {
  at: number
  until: number
  value?: unknown
  pending?: Promise<unknown>
}
const entries = new Map<string, Entry>()

const setMemory = (key: string, entry: Entry) => {
  entries.delete(key)
  entries.set(key, entry)
  while (entries.size > MAX_MEMORY) entries.delete(entries.keys().next().value!)
}

let writes = 0
async function prunePersisted() {
  const d = await db()
  const tx = d.transaction('cache', 'readwrite')
  const index = tx.store.index('at')
  const now = Date.now()
  let count = await tx.store.count()
  for (let cursor = await index.openCursor(); cursor; cursor = await cursor.continue()) {
    if (cursor.value.until <= now || count > MAX_PERSISTED) {
      await cursor.delete()
      count--
    }
  }
  await tx.done
}

async function writePersisted(row: CacheRow) {
  try {
    await (await db()).put('cache', row)
    if (++writes % PRUNE_EVERY === 0) await prunePersisted()
  } catch {
    // Private windows or quota limits simply skip persistence.
  }
}

export function cached<T>(
  key: string,
  load: () => Promise<T>,
  options: number | CacheOptions = 15 * MINUTE,
): Promise<T> {
  const opts: CacheOptions = typeof options === 'number' ? { ttl: options } : options
  const ttl = opts.ttl ?? 15 * MINUTE
  const persist = opts.persist ?? false
  const emptyTtl = opts.emptyTtl
  const fallback = opts.fallback ?? persist

  const hit = entries.get(key)
  if (hit?.pending) return hit.pending as Promise<T>
  if (hit && hit.value !== undefined && Date.now() < hit.until) {
    setMemory(key, hit)
    return Promise.resolve(hit.value as T)
  }

  const pending = (async () => {
    let stale = hit?.value as T | undefined
    if (persist && typeof indexedDB !== 'undefined') {
      try {
        const row = await (await db()).get('cache', key)
        if (row && row.value !== undefined) {
          if (Date.now() < row.until) {
            setMemory(key, { at: row.at, until: row.until, value: row.value })
            return row.value as T
          }
          stale = row.value as T
        }
      } catch {
        // Ignore IDB read failures and fall through to network.
      }
    }
    try {
      const value = await load()
      const isEmpty = value === null || (Array.isArray(value) && value.length === 0)
      const span = isEmpty && emptyTtl !== undefined ? emptyTtl : ttl
      const now = Date.now()
      const until = now + span
      setMemory(key, { at: now, until, value })
      if (persist && span > 0 && typeof indexedDB !== 'undefined') {
        void writePersisted({ key, value, at: now, until })
      }
      return value
    } catch (error) {
      if (fallback && stale !== undefined) {
        const now = Date.now()
        setMemory(key, { at: now, until: now + MINUTE, value: stale })
        return stale
      }
      entries.delete(key)
      throw error
    }
  })()

  setMemory(key, { at: Date.now(), until: 0, value: hit?.value, pending })
  return pending
}

const peek = <T,>(key: string | null) => {
  if (!key) return undefined
  const hit = entries.get(key)
  return hit && hit.value !== undefined && Date.now() < hit.until ? (hit.value as T) : undefined
}

export function localMap<V>(slot: string, limit: number) {
  let map: Map<string, V> | null = null
  const load = (): Map<string, V> => {
    if (map) return map
    map = new Map<string, V>()
    if (typeof localStorage === 'undefined') return map
    try {
      const raw = JSON.parse(localStorage.getItem(slot) ?? '{}') as Record<string, V>
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) map.set(k, v)
      }
    } catch {
      // Ignore corrupt or blocked storage.
    }
    return map
  }
  const flush = (m: Map<string, V>) => {
    if (typeof localStorage === 'undefined') return
    try {
      localStorage.setItem(slot, JSON.stringify(Object.fromEntries(m)))
    } catch {
      // Without storage the cache stays in memory for this session.
    }
  }
  return {
    get(key: string): V | undefined {
      const m = load()
      if (!m.has(key)) return undefined
      const value = m.get(key)!
      m.delete(key)
      m.set(key, value)
      return value
    },
    has(key: string): boolean {
      return load().has(key)
    },
    set(key: string, value: V): void {
      const m = load()
      m.delete(key)
      m.set(key, value)
      while (m.size > limit) m.delete(m.keys().next().value!)
      flush(m)
    },
  }
}

export interface Loaded<T> {
  data: T | undefined
  error: Error | null
  loading: boolean
  retry: () => void
}

/** Loads by key. A null key means there is nothing to load yet. */
export function useLoad<T>(key: string | null, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string | null; data?: T; error: Error | null }>(() => ({
    key,
    data: peek<T>(key),
    error: null,
  }))
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!key) return
    let live = true
    cached(key, load).then(
      (data) => live && setState({ key, data, error: null }),
      (error: Error) => live && setState({ key, error }),
    )
    return () => {
      live = false
    }
    // `load` is identified by `key`; its closure changes on every render.
  }, [key, attempt])

  const current = state.key === key
  const data = current ? state.data : peek<T>(key)
  const error = current ? state.error : null
  return {
    data,
    error,
    loading: key !== null && data === undefined && !error,
    retry: () => {
      setState({ key, error: null })
      setAttempt((n) => n + 1)
    },
  }
}

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`)
  }
}

export const apiUrl = (path: string) => {
  const base = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? ''
  return `${base}${path}`
}

export async function getJson<T>(url: string, timeout = 20_000): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeout) })
    if (res.ok) return res.json() as Promise<T>
    const retriable = res.status === 429 || res.status >= 500
    if (!retriable || attempt >= 2) throw new HttpError(res.status)
    const wait = Number(res.headers.get('retry-after')) * 1000 || 600 * 2 ** attempt
    await new Promise((r) => setTimeout(r, Math.min(wait, 5000)))
  }
}
