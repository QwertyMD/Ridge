import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { api } from './api.mjs'

/** Serves the built app and its API. */
const ROOT = fileURLToPath(new URL('../dist', import.meta.url))
const PORT = Number(process.env.PORT) || 4173
// Only this machine, unless told otherwise.
const HOST = process.env.HOST || '127.0.0.1'
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}

createServer(async (req, res) => {
  try {
    if (await api(req, res)) return
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://local').pathname))
    let file = join(ROOT, path)
    const found = file.startsWith(ROOT + sep) && (await stat(file).catch(() => null))
    if (!found || !found.isFile()) {
      if (extname(path)) return void res.writeHead(404).end()
      file = join(ROOT, 'index.html')
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    createReadStream(file).pipe(res)
  } catch {
    if (!res.headersSent) res.writeHead(400)
    res.end()
  }
}).listen(PORT, HOST, () => console.log(`Ridge is on http://localhost:${PORT}`))
