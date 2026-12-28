import type { Track } from '../types'

/** Only here so songs saved in the first version keep playing. */
export const streamUrl = (track: Track) =>
  `https://api.audius.co/v1/tracks/${track.id.slice(3)}/stream?app_name=Ridge`
