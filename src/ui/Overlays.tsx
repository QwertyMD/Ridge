import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useFiles } from '../state/files'
import { useLibrary } from '../state/library'
import { player } from '../state/player'
import { useUi } from '../state/ui'
import { toast } from '../state/ui'
import { Close, Plus } from './icons'

export function TrackMenu() {
  const menu = useUi((s) => s.menu)
  const close = useUi((s) => s.closeMenu)
  const pick = useUi((s) => s.pick)
  const favourite = useLibrary((s) => (menu ? s.favourites.includes(menu.track.id) : false))
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLElement | null>(null)
  const [at, setAt] = useState({ left: 0, top: 0 })

  useLayoutEffect(() => {
    const el = ref.current
    if (!menu || !el) return
    back.current = document.activeElement as HTMLElement
    const { offsetWidth: w, offsetHeight: h } = el
    setAt({
      left: Math.max(8, Math.min(menu.x - w, innerWidth - w - 8)),
      top: menu.y + h > innerHeight - 8 ? Math.max(8, menu.y - h - 36) : menu.y,
    })
    el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
    const outside = (e: PointerEvent) => !el.contains(e.target as Node) && close()
    addEventListener('pointerdown', outside)
    addEventListener('resize', close)
    return () => {
      removeEventListener('pointerdown', outside)
      removeEventListener('resize', close)
    }
  }, [menu, close])

  if (!menu) return null
  const { track, playlist } = menu
  const items: [string, () => void][] = [
    ['Play next', () => player.playNext([track])],
    ['Add to queue', () => player.enqueue([track])],
    ['Add to a playlist', () => pick([track])],
    [favourite ? 'Remove from favorites' : 'Add to favorites', () => useLibrary.getState().toggleFavourite(track)],
  ]
  if (playlist) items.push(['Remove from this playlist', () => useLibrary.getState().removeAt(playlist.id, playlist.index)])
  if (track.artistPath) items.push(['Go to artist', () => navigate(track.artistPath!)])
  if (track.album?.path) items.push(['Go to album', () => navigate(track.album!.path!)])
  if (track.source === 'file') items.push(['Remove from this browser', () => void useFiles.getState().remove(track)])

  return (
    <div
      ref={ref}
      className="menu"
      role="menu"
      style={at}
      onKeyDown={(e) => {
        const all = [...ref.current!.querySelectorAll<HTMLElement>('button')]
        const here = all.indexOf(document.activeElement as HTMLElement)
        if (e.key === 'ArrowDown') all[(here + 1) % all.length].focus()
        else if (e.key === 'ArrowUp') all[(here - 1 + all.length) % all.length].focus()
        else if (e.key === 'Escape' || e.key === 'Tab') {
          close()
          back.current?.focus()
        } else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {items.map(([label, run]) => (
        <button
          key={label}
          role="menuitem"
          onClick={() => {
            close()
            back.current?.focus({ preventScroll: true })
            run()
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function PlaylistPicker() {
  const picking = useUi((s) => s.picking)
  const pick = useUi((s) => s.pick)
  const playlists = useLibrary((s) => s.playlists)
  const ref = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState('')

  useEffect(() => {
    if (picking) {
      setName('')
      ref.current?.showModal()
    } else ref.current?.close()
  }, [picking])

  const done = () => pick(null)
  return (
    <dialog ref={ref} className="dialog" onClose={done} onClick={(e) => e.target === e.currentTarget && done()} aria-labelledby="picker-title">
      <div className="dialog-body">
        <header>
          <h2 id="picker-title">{picking?.length ? 'Add to a playlist' : 'New playlist'}</h2>
          <button className="icon-button" onClick={done} aria-label="Close"><Close /></button>
        </header>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim() || !picking) return
            useLibrary.getState().createPlaylist(name.trim(), picking)
            toast(picking.length ? `Added to ${name.trim()}` : `Created ${name.trim()}`)
            done()
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Playlist name" aria-label="New playlist name" maxLength={80} />
          <button className="button solid" disabled={!name.trim()}><Plus size={14} /> Create</button>
        </form>
        <ul className="picker" hidden={!picking?.length}>
          {playlists.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => {
                  if (picking) useLibrary.getState().addTo(p.id, picking)
                  done()
                }}
              >
                <span>{p.name}</span> <span>{p.trackIds.length}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  )
}

export function Toasts() {
  const toasts = useUi((s) => s.toasts)
  const dismiss = useUi((s) => s.dismiss)
  return (
    <div className="toasts" role="status">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.text}</span>
          {t.action && (
            <button
              className="text-button"
              onClick={() => {
                t.action!.run()
                dismiss(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/** Files dropped anywhere are added to the library. */
export function DropZone() {
  const [over, setOver] = useState(false)
  const importing = useFiles((s) => s.importing)
  useEffect(() => {
    let depth = 0
    const carries = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (!carries(e)) return
      depth++
      setOver(true)
    }
    const leave = (e: DragEvent) => {
      if (carries(e) && --depth <= 0) {
        depth = 0
        setOver(false)
      }
    }
    const allow = (e: DragEvent) => carries(e) && e.preventDefault()
    const drop = (e: DragEvent) => {
      if (!carries(e)) return
      e.preventDefault()
      depth = 0
      setOver(false)
      void useFiles.getState().add([...e.dataTransfer!.files])
    }
    addEventListener('dragenter', enter)
    addEventListener('dragleave', leave)
    addEventListener('dragover', allow)
    addEventListener('drop', drop)
    return () => {
      removeEventListener('dragenter', enter)
      removeEventListener('dragleave', leave)
      removeEventListener('dragover', allow)
      removeEventListener('drop', drop)
    }
  }, [])
  if (importing) return <div className="importing" role="status">Adding {importing === 1 ? 'your file' : `${importing} files`}</div>
  return over ? <div className="drop"><p>Drop to add these songs</p></div> : null
}
