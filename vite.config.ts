import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist/ui', target: 'es2022', chunkSizeWarningLimit: 1300 },
  worker: { format: 'es' },
})
