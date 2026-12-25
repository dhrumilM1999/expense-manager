import { defineConfig, Plugin, Connect } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'
import { createHash } from 'crypto'

/**
 * Two separate pages are built from this folder:
 *   index.html  →  the public home page (static HTML + a little script, no React)
 *   app.html    →  the app itself (React), served for /dashboard, /login and every other route
 * On the server, .htaccess does the same mapping; in development the middleware below does it.
 */

/** Reads changelog.json: newest release first. */
function readChangelog() {
  return JSON.parse(fs.readFileSync(path.resolve(__dirname, 'changelog.json'), 'utf8')) as Array<Record<string, unknown>>
}

/**
 * Writes version.json (the app's entry file + the newest release) and changelog.json on every
 * build. Open copies of the app poll version.json; when the entry differs from the one they are
 * running, they show "a new version is ready" with that release's notes.
 */
function releaseFiles(): Plugin {
  return {
    name: 'release-files',
    apply: 'build',
    generateBundle(_options, bundle) {
      const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry && c.name === 'app')
      const changelog = readChangelog()
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ entry: entry?.fileName ?? '', built: new Date().toISOString(), ...changelog[0] }, null, 2),
      })
      this.emitFile({ type: 'asset', fileName: 'changelog.json', source: JSON.stringify(changelog, null, 2) })
    },
  }
}

/**
 * Writes /sw.js (from src/pwa/sw.js) with the list of files the installed app needs to open
 * without internet. A new build gives a new list, which makes browsers fetch the new version.
 */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const app = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry && c.name === 'app')
      if (!app || app.type !== 'chunk') this.error('service-worker: app entry not found')
      const css = Object.keys(bundle).filter((f) => /^assets\/app-.*\.css$/.test(f))
      const files = ['app.html', app.fileName, ...app.imports, ...css, 'manifest.webmanifest', 'favicon.svg', 'icon-192.png'].map((f) => '/' + f)
      const source = fs.readFileSync(path.resolve(__dirname, 'src/pwa/sw.js'), 'utf8')
      const build = createHash('sha256').update(source + files.join() + fs.readFileSync(path.resolve(__dirname, 'app.html'), 'utf8')).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__BUILD__', build).replace('__PRECACHE__', JSON.stringify(files)) })
    },
  }
}

/**
 * Home page (index.html) build step: fills <!--CHANGELOG--> with the newest releases and writes
 * the FAQPage structured data from the visible questions, so the two can never drift apart.
 */
function homePage(): Plugin {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const text = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim()
  return {
    name: 'home-page',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (!ctx.filename.endsWith('index.html')) return html
        const fmt = (d?: unknown) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
        const releases = readChangelog().slice(0, 3).map((r) => `
        <div class="lp-release">
          <p class="flex items-center gap-2 flex-wrap"><span class="text-xs font-semibold px-2 py-0.5 rounded-full ${r.major ? 'bg-brand text-white' : 'bg-mint-100 text-brand'}">v${esc(String(r.version))}</span><span class="font-semibold">${esc(String(r.title ?? ''))}</span><span class="text-xs text-muted ml-auto">${fmt(r.date)}</span></p>
          <ul class="mt-2 space-y-1.5 text-[15px] text-muted">${(r.notes as string[]).map((n) => `<li class="flex gap-2"><span class="text-brand">•</span><span>${esc(n)}</span></li>`).join('')}</ul>
        </div>`).join('')
        const faqs = [...html.matchAll(/<details class="lp-faq[^"]*"><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)]
          .map(([, q, a]) => ({ '@type': 'Question', name: text(q), acceptedAnswer: { '@type': 'Answer', text: text(a) } }))
        const jsonld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', '@id': 'https://hisab.free.nf/#faq', mainEntity: faqs })
        return html
          .replace('<!--CHANGELOG-->', releases)
          .replace('<!--FAQ-JSONLD-->', `<script type="application/ld+json">${jsonld}</script>`)
      },
    },
  }
}

/** "/" is the home page; any other page address (no file extension) is the app. */
const toApp: Connect.NextHandleFunction = (req, _res, next) => {
  const url = req.url ?? '/'
  const pathname = url.split('?')[0]
  const wantsPage = (req.headers.accept ?? '').includes('text/html')
  if (wantsPage && pathname !== '/' && pathname !== '/index.html' && !path.extname(pathname)) {
    req.url = '/app.html' + url.slice(pathname.length)
  }
  next()
}
function pageRoutes(): Plugin {
  return {
    name: 'page-routes',
    configureServer(server) {
      // changelog.json is a build output; in development serve it straight from the source file.
      server.middlewares.use('/changelog.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(readChangelog()))
      })
      server.middlewares.use(toApp)
    },
    configurePreviewServer(server) { server.middlewares.use(toApp) },
  }
}

export default defineConfig({
  plugins: [react(), homePage(), releaseFiles(), serviceWorker(), pageRoutes()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src/app') },
  },
  build: {
    rollupOptions: {
      input: {
        home: path.resolve(__dirname, 'index.html'),
        app: path.resolve(__dirname, 'app.html'),
      },
    },
  },
  server: {
    port: 5173,
    host: true, // also reachable from a phone on the same Wi-Fi: http://<this PC's IP>:5173
    // The app calls /backend/api on its own address and this passes it on to Apache, so it works
    // the same from this PC and from a phone (where "localhost" would mean the phone itself).
    proxy: { '/backend': { target: 'http://127.0.0.1', rewrite: (p) => '/expense-manager' + p } },
  },
})
