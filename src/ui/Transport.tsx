import { Link } from 'react-router'
import { player, useCurrent, usePlayer } from '../state/player'
import { useUi } from '../state/ui'
import { TrackArt } from './Art'
import { useListeningRoom } from './hooks'
import {
  Collapse, Expand, Lyrics, Muted, Next, Pause, Play, Previous, Queue, Repeat, RepeatOne, Shuffle, Volume, Wave,
} from './icons'
import { Scrubber } from './Scrubber'
import { FavoriteButton, MoreButton } from './Tracks'

function VolumeControl() {
  const volume = usePlayer((s) => s.volume)
  const muted = usePlayer((s) => s.muted)
  const shown = muted ? 0 : volume
  return (
    <span className="volume">
      <button className="icon-button" onClick={player.toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted}>
        {shown === 0 ? <Muted /> : <Volume />}
      </button>
      <input
        type="range" min={0} max={1} step={0.01} value={shown} aria-label="Volume"
        style={{ '--fill': `${shown * 100}%` } as React.CSSProperties}
        onChange={(e) => player.setVolume(Number(e.target.value))}
      />
    </span>
  )
}

export function Transport() {
  const track = useCurrent()
  const playing = usePlayer((s) => s.playing)
  const loading = usePlayer((s) => s.loading)
  const shuffled = usePlayer((s) => s.shuffled)
  const repeat = usePlayer((s) => s.repeat)
  const last = usePlayer((s) => s.index >= s.queue.length - 1 && s.repeat !== 'all')
  const room = useListeningRoom()
  const panel = useUi((s) => s.panel)
  const setPanel = useUi((s) => s.setPanel)
  if (!track) return null

  const show = (p: 'lyrics' | 'queue' | 'visualizer') => {
    if (!room.open) {
      setPanel(p)
      room.enter()
    } else setPanel(panel === p ? null : p)
  }
  const roomLabel = room.open ? 'Close full view' : 'Open full view'
  const toggleRoom = room.open ? room.leave : room.enter

  return (
    <footer className="transport" aria-label="Player" data-playing={playing && !loading || undefined}>
      <div className="controls">
        <div className="now">
          <button className="now-art" onClick={toggleRoom} aria-label={roomLabel}>
            <TrackArt key={track.id} track={track} eager />
          </button>
          <span className="now-words" key={track.id}>
            {track.album?.path ? (
              <Link to={track.album.path} className="now-title">{track.title}</Link>
            ) : (
              <span className="now-title">{track.title}</span>
            )}
            {track.artistPath ? <Link to={track.artistPath}>{track.artist}</Link> : <span>{track.artist}</span>}
          </span>
          <FavoriteButton track={track} size={20} />
        </div>

        <div className="keys">
          <button className="icon-button extra-key" data-on={shuffled || undefined} aria-pressed={shuffled} aria-label="Shuffle" onClick={player.toggleShuffle}><Shuffle /></button>
          <button className="icon-button extra-key" aria-label="Previous" onClick={player.previous}><Previous size={22} /></button>
          <button className="main-key" aria-label={playing ? 'Pause' : 'Play'} data-loading={(loading && playing) || undefined} onClick={player.toggle}>
            {playing ? <Pause size={22} /> : <Play size={22} />}
          </button>
          <button className="icon-button" aria-label="Next" onClick={player.next} disabled={last}><Next size={22} /></button>
          <button
            className="icon-button extra-key" data-on={repeat !== 'off' || undefined} onClick={player.cycleRepeat}
            aria-label={{ off: 'Repeat is off', all: 'Repeating the queue', one: 'Repeating this song' }[repeat]}
          >
            {repeat === 'one' ? <RepeatOne /> : <Repeat />}
          </button>
        </div>

        <Scrubber />
        <div className="extras">
          <VolumeControl />
          <button
            className="icon-button" aria-label="Visualizer" title="Visualizer (V)" aria-pressed={room.open && panel === 'visualizer'}
            data-on={(room.open && panel === 'visualizer') || undefined} onClick={() => show('visualizer')}
          ><Wave size={21} /></button>
          <button className="icon-button" aria-label="Lyrics" aria-pressed={room.open && panel === 'lyrics'} data-on={(room.open && panel === 'lyrics') || undefined} onClick={() => show('lyrics')}><Lyrics /></button>
          <button className="icon-button" aria-label="Queue" aria-pressed={room.open && panel === 'queue'} data-on={(room.open && panel === 'queue') || undefined} onClick={() => show('queue')}><Queue /></button>
          <MoreButton track={track} />
          <button className="icon-button" aria-label={roomLabel} onClick={toggleRoom}>{room.open ? <Collapse /> : <Expand />}</button>
        </div>
      </div>
    </footer>
  )
}
