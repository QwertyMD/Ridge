import { create } from 'zustand'
import type { Track } from '../types'

export interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
}
export interface MenuState {
  track: Track
  x: number
  y: number
  /** Set when the row belongs to one of the listener's playlists. */
  playlist?: { id: string; index: number }
}

interface Ui {
  toasts: Toast[]
  menu: MenuState | null
  /** Tracks waiting for a playlist to be chosen. */
  picking: Track[] | null
  panel: 'lyrics' | 'queue' | 'visualizer' | null
  openMenu: (m: MenuState) => void
  closeMenu: () => void
  pick: (tracks: Track[] | null) => void
  setPanel: (p: Ui['panel']) => void
  dismiss: (id: number) => void
}

export const useUi = create<Ui>((set) => ({
  toasts: [],
  menu: null,
  picking: null,
  panel: null,
  openMenu: (menu) => set({ menu }),
  closeMenu: () => set({ menu: null }),
  pick: (picking) => set({ picking }),
  setPanel: (panel) => set({ panel }),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

let next = 1
export function toast(text: string, action?: Toast['action']) {
  const id = next++
  useUi.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, action }] }))
  setTimeout(() => useUi.getState().dismiss(id), action ? 7000 : 4000)
}
