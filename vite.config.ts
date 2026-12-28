import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import { api } from './server/api.mjs'

const handler: Connect.NextHandleFunction = (req, res, next) => {
  void api(req, res).then((done) => {
    if (!done) next()
  }, next)
}

/** The same API the production server answers, inside `npm run dev`. */
const localApi: Plugin = {
  name: 'ridge-api',
  configureServer: (server) => void server.middlewares.use(handler),
  configurePreviewServer: (server) => void server.middlewares.use(handler),
}

export default defineConfig(({ mode }) => {
  process.env.YOUTUBE_API_KEY ??= loadEnv(mode, process.cwd(), 'YOUTUBE_').YOUTUBE_API_KEY
  return {
    base: process.env.VITE_BASE || '/',
    plugins: [react(), localApi],
    build: { target: 'es2024' },
  }
})
