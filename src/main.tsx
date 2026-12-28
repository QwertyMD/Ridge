import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router'
import { AlbumPage, ArtistPage, FavoritesPage, FilesPage, HistoryPage, MixPage, PlaylistPage } from './pages/Collections'
import { HomePage } from './pages/Home'
import { LibraryPage } from './pages/Library'
import { SearchPage } from './pages/Search'
import { SettingsPage } from './pages/Settings'
import { useFiles } from './state/files'
import { resume } from './state/player'
import { Shell } from './ui/Shell'

const Lost = () => (
  <div className="note">
    <p>There is nothing at this address.</p>
    <Link className="button" to="/">Go home</Link>
  </div>
)

// Labels let their videos play on localhost but refuse a bare address.
if (location.hostname === '127.0.0.1') location.hostname = 'localhost'

void useFiles.getState().load().then(resume)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<HomePage />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="album/:id" element={<AlbumPage />} />
          <Route path="mix/:id" element={<MixPage />} />
          <Route path="artist/:id" element={<ArtistPage />} />
          <Route path="playlist/:id" element={<PlaylistPage />} />
          <Route path="favorites" element={<FavoritesPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="files" element={<FilesPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Lost />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`))
}
