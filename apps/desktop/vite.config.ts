import { realpathSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const SRC_DIR = realpathSync.native(fileURLToPath(new URL('./src', import.meta.url)))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': SRC_DIR } },
  build: { outDir: 'dist/window', emptyOutDir: true, license: { fileName: 'licenses.md' } },
  server: { port: 5180, strictPort: true },
})
