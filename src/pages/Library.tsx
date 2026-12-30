import { Link } from 'react-router'
import { count } from '../lib/format'
import { artOf, useFiles } from '../state/files'
import { tracksOf, useLibrary } from '../state/library'
import { useUi } from '../state/ui'
import type { Collection } from '../types'
import { ArtistCards, Cards, Section } from '../ui/Bits'
import { Folder, HeartFull, History, Plus, Right } from '../ui/icons'

export function LibraryPage() {
  const { favourites, playlists, sets, artists, tracks, heard } = useLibrary()
  const files = useFiles((s) => s.list)
  const mine: Collection[] = playlists.map((p) => {
    const lead = tracksOf(p.trackIds, tracks)[0]
    return { id: p.id, kind: 'playlist', title: p.name, by: count(p.trackIds.length, 'song'), path: `/playlist/${p.id}`, art: lead ? artOf(lead) : null }
  })
  const albums = sets.filter((s) => s.kind === 'album')
  const saved = sets.filter((s) => s.kind === 'playlist')
  return (
    <>
      <h1 className="page-title">Library</h1>
      <ul className="shortcuts">
        <li><Link to="/favorites"><HeartFull size={22} /><b>Favorites</b><span>{count(favourites.length, 'song')}</span><Right size={16} /></Link></li>
        <li><Link to="/history"><History size={22} /><b>History</b><span>{count(heard.length, 'song')}</span><Right size={16} /></Link></li>
        <li><Link to="/files"><Folder size={22} /><b>Your files</b><span>{count(files.length, 'song')}</span><Right size={16} /></Link></li>
      </ul>
      <Section
        title="Your playlists"
        aside={<button className="button" onClick={() => useUi.getState().pick([])}><Plus size={14} /> New playlist</button>}
      >
        {mine.length ? <Cards items={mine} grid /> : <p className="hint">No playlists yet. Make one, then add songs from any song’s menu.</p>}
      </Section>
      {albums.length > 0 && <Section title="Saved albums"><Cards items={albums} grid /></Section>}
      {saved.length > 0 && <Section title="Saved playlists"><Cards items={saved} grid /></Section>}
      {artists.length > 0 && <Section title="Artists you follow"><ArtistCards artists={artists} /></Section>}
    </>
  )
}
