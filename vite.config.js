import { defineConfig } from 'vite'
import { copyFileSync } from 'node:fs'

export default defineConfig({
  // GitHub Pages serves the site from /<repo-name>/; the deploy workflow sets BASE_PATH
  base: process.env.BASE_PATH || '/',
  plugins: [
    {
      // GitHub Pages shows 404.html for any missing path, so the kite page becomes the real 404 page
      name: 'copy-404',
      closeBundle() {
        try { copyFileSync('dist/index.html', 'dist/404.html') } catch {}
      },
    },
  ],
})
