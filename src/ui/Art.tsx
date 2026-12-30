import { useState } from 'react'
import { useFiles } from '../state/files'
import type { Track } from '../types'
import sleeve from './sleeve.svg'

export function Art({ art, alt = [], eager }: { art: string | null; alt?: string[]; eager?: boolean }) {
  const [failed, setFailed] = useState<{ art: string | null; n: number }>({ art, n: 0 })
  const n = failed.art === art ? failed.n : 0
  const src = [art, ...alt].filter(Boolean)[n]
  return (
    <span className="art">
      {src ? (
        <img
          src={src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false}
          onError={() => setFailed({ art, n: n + 1 })}
        />
      ) : (
        <img src={sleeve} alt="" draggable={false} />
      )}
    </span>
  )
}

export function TrackArt({ track, eager }: { track: Track; eager?: boolean }) {
  const own = useFiles((s) => (track.source === 'file' ? s.byId[track.id]?.art : null))
  return <Art art={track.source === 'file' ? (own ?? null) : track.art} alt={track.artAlt} eager={eager} />
}
