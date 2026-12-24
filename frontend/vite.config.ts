import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'

/**
 * Writes version.json next to index.html on every build. Open copies of the app poll it and,
 * when the entry file differs from the one they're running, offer a reload ("new update").
 * The notes come from release.json — set "major": true to show them as a What's new list.
 */
function versionFile(): Plugin {
  return {
    name: 'version-file',
    apply: 'build',
    generateBundle(_options, bundle) {
      const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry)
      const release = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'release.json'), 'utf8'))
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ entry: entry?.fileName ?? '', built: new Date().toISOString(), ...release }, null, 2),
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), versionFile()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: { port: 5173 },
})
