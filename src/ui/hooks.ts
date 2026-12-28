import { useEffect, useSyncExternalStore } from 'react'
import { useLocation, useNavigate, useOutletContext } from 'react-router'
import { useCurrent } from '../state/player'
import { suggest } from '../state/room'

const useMedia = (query: string) =>
  useSyncExternalStore(
    (w) => {
      const m = matchMedia(query)
      m.addEventListener('change', w)
      return () => m.removeEventListener('change', w)
    },
    () => matchMedia(query).matches,
  )

/** No room for the record beside the page. Matches the breakpoint in styles.css. */
export const useNarrow = () => useMedia('(max-width: 899px)')
export const useCalm = () => useMedia('(prefers-reduced-motion: reduce)')

/** The full view is a hash, so the back button leaves it. */
export function useListeningRoom() {
  const location = useLocation()
  const navigate = useNavigate()
  const open = location.hash === '#room'
  return {
    open,
    enter: () => {
      if (!open) navigate({ pathname: location.pathname, search: location.search, hash: 'room' }, { state: { entered: true } })
    },
    leave: () => {
      if (!open) return
      if ((location.state as { entered?: boolean } | null)?.entered) navigate(-1)
      else navigate({ pathname: location.pathname, search: location.search }, { replace: true })
    },
  }
}

export type IdleArt = { art: string; alt?: string[] } | null
export interface ShellContext {
  setIdleArt: (a: IdleArt) => void
}

/** Until something plays, the room and the record wear the cover this page is about. */
export function useIdleCover(art: string | null | undefined, alt?: string[]) {
  const { setIdleArt } = useOutletContext<ShellContext>()
  const hasTrack = Boolean(useCurrent())
  useEffect(() => {
    if (hasTrack || !art) return
    setIdleArt({ art, alt })
    void suggest(art, alt)
  }, [art, hasTrack])
}
