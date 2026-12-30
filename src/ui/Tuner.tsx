import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { NavLink, useLocation } from 'react-router'
import { artOf } from '../state/files'
import { tracksOf, useLibrary } from '../state/library'
import { useUi } from '../state/ui'
import { Art } from './Art'
import { Compass, Heart, Library, Playlists, Plus } from './icons'

function PlaylistNav({ onToggle, preview }: { onToggle: (open: boolean) => void; preview: () => void }) {
  const playlists = useLibrary((s) => s.playlists)
  const sets = useLibrary((s) => s.sets)
  const tracks = useLibrary((s) => s.tracks)
  const { pathname } = useLocation()
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    menu.current?.hidePopover()
  }, [pathname])

  return (
    <>
      <button className="playlist-toggle" popoverTarget="saved"
        onFocus={(e) => e.target.matches(':focus-visible') && preview()}>
        <Playlists />Playlists
      </button>
      <div id="saved" ref={menu} popover="auto" className="saved"
        onToggle={(e) => onToggle(e.newState === 'open')} onClick={() => menu.current?.hidePopover()}>
        <button onClick={() => useUi.getState().pick([])}><Plus size={16} /> New playlist</button>
        {playlists.map((p) => {
          const lead = tracksOf(p.trackIds, tracks)[0]
          return (
            <NavLink key={p.id} to={`/playlist/${p.id}`}>
              <Art art={lead ? artOf(lead) : null} /><span>{p.name}</span>
            </NavLink>
          )
        })}
        {sets.length > 0 && <h2>Saved in library</h2>}
        {sets.map((c) => <NavLink key={c.id} to={c.path}><Art art={c.art} /><span>{c.title}</span></NavLink>)}
        <NavLink to="/library"><Library size={16} /> View library</NavLink>
      </div>
    </>
  )
}

const stations = [
  { path: '/', name: 'Discover', Icon: Compass },
  { path: '/library', name: 'Library', Icon: Library },
  { path: '/favorites', name: 'Favorites', Icon: Heart },
]
const count = stations.length + 1
const clamp = (i: number) => Math.min(count - 1, Math.max(0, Math.round(i)))

/** The scale and knob operate the same links as the station names. */
export function Tuner() {
  const { pathname } = useLocation()
  const [playlists, setPlaylists] = useState(false)
  const saved = useLibrary((s) => s.sets.some((item) => item.path === pathname))
  const [preview, setPreview] = useState<number | null>(null)
  const links = useRef<HTMLDivElement>(null)
  const turn = useRef<{ x: number; y: number; start: number; moved: boolean } | null>(null)
  const route = stations.findIndex((station) => station.path === pathname)
  const active = playlists || saved || pathname.startsWith('/playlist/') ? count - 1
    : ['/history', '/files'].includes(pathname) ? 1 : route
  const selected = preview ?? active
  const dial = Math.max(0, selected)
  const station = (i: number) => links.current?.querySelectorAll<HTMLElement>(':scope > a, :scope > button')[i]
  const choose = (i: number) => {
    setPreview(null)
    station(i)?.click()
  }
  const releaseDial = (x: number, y: number) => {
    const start = turn.current
    turn.current = null
    if (start?.moved) choose(clamp(start.start + (x - start.x + start.y - y) / 32))
    else choose((active + 1) % count)
  }

  return (
    <nav
      className="tuner" aria-label="Main" data-station={selected}
      style={{ '--station': dial, '--stops': count } as CSSProperties}
      onKeyDown={(e) => {
        if (e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || (e.target as HTMLElement).closest('.saved')) return
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 }[e.key]
        if (!step) return
        e.preventDefault()
        const next = (dial + step + count) % count
        station(next)?.focus()
      }}
    >
      <div className="stations" ref={links} onBlur={() => setPreview(null)}>
        {stations.map(({ path, name, Icon }, i) => (
          <NavLink key={path} to={path} end
            onFocus={(e) => e.target.matches(':focus-visible') && setPreview(i)}
            onClick={() => { setPreview(null); if (path === pathname) scrollTo(0, 0) }}>
            <Icon />{name}
          </NavLink>
        ))}
        <PlaylistNav onToggle={setPlaylists} preview={() => setPreview(count - 1)} />
      </div>
      <div className="dial-strip" aria-hidden="true"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setPreview(stationAt(e.currentTarget, e.clientX))
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) setPreview(stationAt(e.currentTarget, e.clientX))
        }}
        onTouchEnd={(e) => e.preventDefault()}
        onPointerUp={(e) => {
          if (e.pointerType === 'touch' && e.isPrimary) choose(stationAt(e.currentTarget, e.clientX))
        }}
        onClick={(e) => choose(stationAt(e.currentTarget, e.clientX))}
        onLostPointerCapture={() => setPreview(null)}
      >
        <i className="needle" />
      </div>
      <button className="dial" aria-label="Next section" title="Drag to tune, click for the next section"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          turn.current = { x: e.clientX, y: e.clientY, start: Math.max(0, active), moved: false }
        }}
        onPointerMove={(e) => {
          const start = turn.current
          if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          const distance = e.clientX - start.x + start.y - e.clientY
          if (Math.abs(distance) > 5) start.moved = true
          if (start.moved) setPreview(clamp(start.start + distance / 32))
        }}
        onPointerCancel={() => { turn.current = null; setPreview(null) }}
        onTouchEnd={(e) => e.preventDefault()}
        onPointerUp={(e) => {
          if (e.pointerType === 'touch' && e.isPrimary) releaseDial(e.clientX, e.clientY)
        }}
        onClick={(e) => releaseDial(e.clientX, e.clientY)}
      ><i /></button>
    </nav>
  )
}

function stationAt(scale: HTMLElement, x: number) {
  const { left, width } = scale.getBoundingClientRect()
  return clamp((x - left) / width * count - .5)
}
