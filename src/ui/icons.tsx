import type { ReactNode } from 'react'

const icon = (body: ReactNode) =>
  function Icon({ size = 20 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        {body}
      </svg>
    )
  }
const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const Play = icon(<path d="M6 3v18l15-9z" />)
export const Pause = icon(<path d="M5 3h5v18H5zM14 3h5v18h-5z" />)
export const Next = icon(<path d="M4 4v16l11-8zM16 4h4v16h-4z" />)
export const Previous = icon(<path d="M20 4v16L9 12zM4 4h4v16H4z" />)
export const Shuffle = icon(
  <path {...stroke} d="M2 7h4l10 10h5M2 17h4l3-3M13 10l3-3h5M18 3.5 21.5 7 18 10.5M18 13.5l3.5 3.5-3.5 3.5" />,
)
export const Repeat = icon(<path {...stroke} d="M3 11V6h17M16.5 2.5 20 6l-3.500 3.500M21 13v5H4M7.500 21.500 4 18l3.500-3.500" />)
export const RepeatOne = icon(
  <>
    <path {...stroke} d="M3 11V6h17M16.500 2.500 20 6l-3.500 3.500M21 13v5H4M7.500 21.500 4 18l3.500-3.500" />
    <path d="M10.200 9h3v6.500h-3z" />
  </>,
)
const heart = 'M12 20.500 3.300 12A5.300 5.300 0 0 1 11 4.800l1 1 1-1a5.300 5.300 0 0 1 7.700 7.200z'
export const Heart = icon(<path {...stroke} strokeWidth={1.8} d={heart} />)
export const HeartFull = icon(<path d={heart} />)
export const More = icon(<g><circle cx="4" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="20" cy="12" r="1.8" /></g>)
export const Search = icon(<path {...stroke} d="M10.500 3.500a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15.500 15.500 21 21" />)
export const Volume = icon(
  <>
    <path d="M2 8.500h5L13 3v18l-6-5.500H2z" />
    <path {...stroke} d="M16.500 8a5.500 5.500 0 0 1 0 8M19 4.500a10 10 0 0 1 0 15" />
  </>,
)
export const Muted = icon(
  <>
    <path d="M2 8.500h5L13 3v18l-6-5.500H2z" />
    <path {...stroke} d="m16.500 9 5.500 6M22 9l-5.500 6" />
  </>,
)
export const Queue = icon(<path d="M2 4h20v3H2zM2 10.500h20v3H2zM2 17h11v3H2zM16 15v7l6-3.500z" />)
export const Lyrics = icon(<path d="M2 4h13v3H2zM2 10.500h20v3H2zM2 17h9v3H2z" />)
export const Expand = icon(<path {...stroke} d="M14 3.500h6.500V10M20.500 3.500 13 11M10 20.500H3.500V14M3.500 20.500 11 13" />)
export const Collapse = icon(<path {...stroke} d="m4 8 8 8 8-8" />)
export const Close = icon(<path {...stroke} d="m4 4 16 16M20 4 4 20" />)
export const Settings = icon(
  <path {...stroke} d="M2 7h9M17 7h5M14 3.800v6.400M2 17h4M12 17h10M9 13.800v6.400" />,
)
export const Plus = icon(<path d="M10.400 3h3.200v7.400H21v3.200h-7.400V21h-3.200v-7.400H3v-3.200h7.400z" />)
export const Home = icon(<path d="M12 2.500 22 11v10.500h-7V14H9v7.500H2V11z" />)
export const Library = icon(<path {...stroke} d="M4 3v18M9 3v18M14 4l3-1 4 17-3 1Z" />)
export const Folder = icon(<path {...stroke} d="M2 6q0-2 2-2h5l2.5 3H20q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z" />)
export const Note = icon(<path d="M9 3.500 21 1v15.500a3.700 3.700 0 1 1-3-3.600V6.600L12 7.900v10.600a3.700 3.700 0 1 1-3-3.600z" />)

export const Compass = icon(
  <g {...stroke}><circle cx="12" cy="12" r="9.5" /><path d="M16 8l-2.6 5.4L8 16l2.6-5.4Z" /></g>,
)
export const History = icon(<path {...stroke} d="M3 4v5h5M3 9a9.2 9.2 0 1 1 .5 7M12 7v5l3.5 2" />)
export const Playlists = icon(<path {...stroke} d="M3 5h14M3 11h9M3 17h5M18 17V9l4-1M18 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0" />)
export const Left = icon(<path {...stroke} d="m14.5 5-7 7 7 7" />)
export const Right = icon(<path {...stroke} d="m9.5 5 7 7-7 7" />)
export const Wave = icon(<path {...stroke} d="M2 10v4M6 6v12M10 2v20M14 8v8M18 5v14M22 10v4" />)

export function RidgeMark() {
  return (
    <svg width="40" height="34" viewBox="0 0 40 34" fill="none" stroke="currentColor" strokeWidth="3.6" aria-hidden="true">
      {[0, 7, 14].map(x => <ellipse key={x} cx={13 + x} cy="17" rx="9" ry="15" transform={`rotate(28 ${13 + x} 17)`} />)}
    </svg>
  )
}
