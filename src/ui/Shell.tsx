import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router'
import { artOf } from '../state/files'
import { tracksOf, useLibrary } from '../state/library'
import { currentTrack, player, useCurrent } from '../state/player'
import { suggest } from '../state/room'
import { useUi } from '../state/ui'
import { Art } from './Art'
import { useListeningRoom, type IdleArt, type ShellContext } from './hooks'
import { Folder, HeartFull, Home, Library, Plus, Search, Settings } from './icons'
import { DropZone, PlaylistPicker, Toasts, TrackMenu } from './Overlays'
import { Room } from './Room'
import { Stage } from './Stage'
import { Transport } from './Transport'

function SearchBox() {
  const [params] = useSearchParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const onSearch = pathname === '/search'
  const [text, setText] = useState(onSearch ? (params.get('q') ?? '') : '')
  const timer = useRef(0)

  useEffect(() => {
    if (!onSearch) setText('')
  }, [onSearch])

  const go = (q: string) => {
    clearTimeout(timer.current)
    if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`, { replace: onSearch })
  }
  return (
    <form
      className="search" role="search"
      onSubmit={(e) => {
        e.preventDefault()
        go(text)
      }}
    >
      <Search size={18} />
      <input
        id="search" type="search" value={text} placeholder="Songs, artists, albums or a YouTube link" aria-label="Search"
        autoComplete="off" enterKeyHint="search"
        onChange={(e) => {
          setText(e.target.value)
          clearTimeout(timer.current)
          const q = e.target.value
          timer.current = window.setTimeout(() => go(q), 320)
        }}
      />
    </form>
  )
}

const Item = ({ to, icon, children, end }: { to: string; icon: ReactNode; children: ReactNode; end?: boolean }) => (
  <NavLink to={to} end={end} title={typeof children === 'string' ? children : undefined}>{icon}<span>{children}</span></NavLink>
)

function Sidebar() {
  const playlists = useLibrary((s) => s.playlists)
  const sets = useLibrary((s) => s.sets)
  const tracks = useLibrary((s) => s.tracks)
  return (
    <aside className="side">
      <NavLink to="/" className="wordmark" aria-label="Ridge, home">Ridge</NavLink>
      <nav aria-label="Main">
        <Item to="/" end icon={<Home />}>Home</Item>
        <Item to="/favorites" icon={<HeartFull />}>Favorites</Item>
        <Item to="/library" end icon={<Library />}>Library</Item>
        <Item to="/files" icon={<Folder />}>Your files</Item>
      </nav>
      <div className="side-lists">
        <header>
          <h2>Playlists</h2>
          <button className="icon-button" aria-label="New playlist" onClick={() => useUi.getState().pick([])}><Plus size={16} /></button>
        </header>
        <nav aria-label="Playlists">
          {playlists.map((p) => {
            const lead = tracksOf(p.trackIds, tracks)[0]
            return <Item key={p.id} to={`/playlist/${p.id}`} icon={<Art art={lead ? artOf(lead) : null} />}>{p.name}</Item>
          })}
          {sets.map((c) => <Item key={c.id} to={c.path} icon={<Art art={c.art} />}>{c.title}</Item>)}
        </nav>
        {!playlists.length && !sets.length && <p>Playlists you make and albums you save show up here.</p>}
      </div>
    </aside>
  )
}

function useKeys(room: ReturnType<typeof useListeningRoom>) {
  const latest = useRef(room)
  latest.current = room
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input, textarea, select, dialog, [role=menu]')) return
      const { open, enter, leave } = latest.current
      const ui = useUi.getState()
      const panel = (p: 'lyrics' | 'queue') => {
        ui.setPanel(open && ui.panel === p ? null : p)
        enter()
      }
      const track = currentTrack()
      switch (e.key) {
        case ' ':
          if (el.closest('button, a')) return
          player.toggle()
          break
        case 'ArrowRight':
          if (!e.shiftKey) return
          player.next()
          break
        case 'ArrowLeft':
          if (!e.shiftKey) return
          player.previous()
          break
        case '/':
          document.getElementById('search')?.focus()
          break
        case 'Escape':
          leave()
          break
        case 'f':
          if (track) (open ? leave : enter)()
          break
        case 'l':
          if (track) panel('lyrics')
          break
        case 'q':
          if (track) panel('queue')
          break
        case 'h':
          if (track) useLibrary.getState().toggleFavourite(track)
          break
        case 'm':
          player.toggleMute()
          break
        case 's':
          player.toggleShuffle()
          break
        case 'r':
          player.cycleRepeat()
          break
        default:
          return
      }
      e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
}

/** The cover, blown up and blurred until only its light is left. */
function Glow({ art }: { art: string | null }) {
  const [layers, setLayers] = useState<{ art: string; key: number }[]>([])
  useEffect(() => {
    if (!art) return
    const key = Date.now()
    setLayers((l) => [...l.slice(-1), { art, key }])
    const t = setTimeout(() => setLayers((l) => l.slice(-1)), 1800)
    return () => clearTimeout(t)
  }, [art])
  return <div className="glow" aria-hidden="true">{layers.map((l) => <img key={l.key} src={l.art} alt="" />)}</div>
}

export function Shell() {
  // The record never sits blank for someone who has listened before.
  const [idleArt, setIdleArt] = useState<IdleArt>(() => {
    const { heard, tracks } = useLibrary.getState()
    const art = tracks[heard[0]?.id]?.art
    if (art && !currentTrack()) void suggest(art)
    return art ? { art } : null
  })
  const { pathname } = useLocation()
  const room = useListeningRoom()
  const track = useCurrent()
  const panel = useUi((s) => s.panel)
  const inRoom = room.open && track !== null
  useKeys(room)

  useEffect(() => {
    scrollTo(0, 0)
  }, [pathname])
  useEffect(() => {
    document.documentElement.toggleAttribute('data-room', inRoom)
  }, [inRoom])

  return (
    <div className="shell" data-player={track ? '' : undefined}>
      <a className="skip" href="#main">Skip to music</a>
      <Glow art={track ? artOf(track) : (idleArt?.art ?? null)} />
      <Stage room={inRoom} panel={panel !== null} idleArt={idleArt} />
      <div className="browse" inert={inRoom}>
        <Sidebar />
        <div className="page">
          <header className="top">
            <SearchBox />
            <NavLink className="icon-button" to="/settings" aria-label="Settings"><Settings /></NavLink>
          </header>
          <main id="main" tabIndex={-1}>
            <Outlet context={{ setIdleArt } satisfies ShellContext} />
          </main>
        </div>
      </div>
      {inRoom && <Room leave={room.leave} />}
      <Transport />
      <TrackMenu />
      <PlaylistPicker />
      <Toasts />
      <DropZone />
    </div>
  )
}
