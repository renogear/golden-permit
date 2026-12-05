import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  // Local dev with the backend: npm run server, then VITE_BACKEND=1 npm run dev
  server: { proxy: { '/api': 'http://localhost:8787' } },
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 4000 },
})
