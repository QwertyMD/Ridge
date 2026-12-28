import { useEffect, useState } from 'react'

const MINUTE = 60_000

interface Entry {
  at: number
  value?: unknown
  pending?: Promise<unknown>
}
const entries = new Map<string, Entry>()

export function cached<T>(key: string, load: () => Promise<T>, ttl = 15 * MINUTE): Promise<T> {
  const hit = entries.get(key)
  if (hit?.pending) return hit.pending as Promise<T>
  if (hit && hit.value !== undefined && Date.now() - hit.at < ttl) return Promise.resolve(hit.value as T)
  const pending = load().then(
    (value) => {
      entries.set(key, { at: Date.now(), value })
      return value
    },
    (error) => {
      entries.delete(key)
      throw error
    },
  )
  entries.set(key, { at: Date.now(), pending })
  return pending
}

const peek = <T,>(key: string | null) => (key ? (entries.get(key)?.value as T | undefined) : undefined)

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
