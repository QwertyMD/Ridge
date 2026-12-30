# Ridge

A dark, full-screen music player. Search any song, album or artist, play it, keep it in favorites or a playlist. The record on the right takes its colours from the cover and can be grabbed to jump around in the song.

## Run it

```sh
npm install
npm run dev
```

Or built, on http://localhost:4173:

```sh
npm run build
npm start
```

Needs Node 22 or newer. Open it through `localhost`, not `127.0.0.1`: many label videos refuse to play on a bare address. Set `PORT` to change the port.

Uploading `dist` to a static host is not enough. The small server in `server/` also answers `/api`, and without it there is no search and no way to find songs.

## Where the music comes from

| What | From |
| --- | --- |
| Songs, albums, artists, charts, covers | Deezer's public catalogue |
| The sound of those songs | YouTube, in its own embedded player, kept out of sight |
| Anything Deezer does not list | YouTube Music search, or a pasted YouTube link |
| Lyrics | LRCLIB |
| Your own files | Stay in this browser and play offline |

When you press play, the server looks the song up on YouTube Music, compares title, artist and length, and hands the page the best video plus a few spares. If one refuses to be embedded, the next is tried. Nothing is downloaded or converted.

Things to know:

- **The video is hidden.** YouTube's terms ask for its player to be visible, at 200 by 200 pixels or more, so this goes against them. If YouTube plays an ad, you hear it and cannot skip it.
- **The lookup is unofficial.** It uses [youtubei.js](https://github.com/LuanRT/YouTube.js), which can break when YouTube changes something. `npm update youtubei.js` usually fixes that. As a spare, put an official key in `.env` (see `.env.example`); Google allows about 100 searches a day with it.
- **A match can be wrong.** Rare songs sometimes land on a live or longer version.
- **Personal use.** Putting this on the public internet for others needs a proper look at the terms of YouTube and Deezer first.

## The record

Drag the tuner scale to switch sections. On desktop you can also turn the knob or click it to advance. Swipe the sleeve to change tracks. Drag the wave below the playback controls to seek, or focus it and use the arrow keys for five-second jumps.

With a track loaded, press `V` or tap the waveform icon in full view to open the visualizer. Press `Esc` to return to browsing. The player follows your device’s reduced motion setting.

For your own files, the ridges are the real loudness of the song. Pages may not read the sound of YouTube's player, so for those songs the ridges are made up: they follow the song's real tempo when Deezer knows it, and are always the same for the same song.

## Your library

Favorites, playlists, saved albums and history are kept in this browser. Settings has export and import for moving them.

## Keys

Space plays and pauses, Shift with the arrows changes song, `/` searches, `F` opens the full view, `V` visualizer, `L` lyrics, `Q` queue, `H` favorites the song, `M` mutes, `S` shuffles, `R` repeats.

## Code

- `server/` finds songs and serves the built app
- `src/sources/` talks to Deezer, YouTube, LRCLIB and local files
- `src/state/` holds the player, the library and the colours
- `src/gl/` draws the record
- `src/ui/`, `src/pages/` are the interface

`npm test` runs the unit tests, `npm run typecheck` the types.
