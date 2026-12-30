import { makeBackup, parseBackup, useLibrary } from '../state/library'
import { player, usePlayer } from '../state/player'
import { toast } from '../state/ui'
import { Section } from '../ui/Bits'

const KEYS: [string, string][] = [
  ['Space', 'Play or pause'], ['Shift and arrows', 'Previous or next song'], ['F', 'Full view'], ['V', 'Visualizer'], ['L', 'Lyrics'],
  ['Q', 'Queue'], ['H', 'Favorite this song'], ['S', 'Shuffle'], ['R', 'Repeat'], ['M', 'Mute'], ['/', 'Search'],
]

export function SettingsPage() {
  const carryOn = usePlayer((s) => s.carryOn)
  const save = () => {
    const url = URL.createObjectURL(new Blob([makeBackup()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `ridge-library-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const restore = async (file: File | undefined) => {
    if (!file) return
    try {
      const data = parseBackup(await file.text())
      const { tracks, favourites, playlists, sets, artists, heard } = useLibrary.getState()
      const before = { tracks, favourites, playlists, sets, artists, heard }
      useLibrary.getState().replaceAll(data)
      toast('Library restored', { label: 'Undo', run: () => useLibrary.getState().replaceAll(before) })
    } catch {
      toast('That file is not a Ridge backup')
    }
  }
  return (
    <div className="settings">
      <h1 className="page-title">Settings</h1>
      <Section title="Playback">
        <label className="setting">
          <span>Keep playing similar songs<small>When your queue runs out</small></span>
          <input type="checkbox" checked={carryOn} onChange={(e) => player.setCarryOn(e.target.checked)} />
        </label>
      </Section>
      <Section title="Backup">
        <p className="hint">Favorites and playlists are stored in this browser. Export them to move to another one. Audio files are not included.</p>
        <div className="buttons">
          <button className="button" onClick={save}>Export library</button>
          <label className="button file-button">
            Import library
            <input
              type="file" accept="application/json,.json"
              onChange={(e) => {
                void restore(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        </div>
      </Section>
      <Section title="Keyboard">
        <dl className="key-list">{KEYS.map(([k, what]) => <div key={k}><dt>{k}</dt><dd>{what}</dd></div>)}</dl>
      </Section>
      <p className="hint">Song listings come from Deezer, playback from YouTube, lyrics from LRCLIB.</p>
    </div>
  )
}
