import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    // Two pages: the app, and the free pay calculator at /paysheet.
    rollupOptions: { input: { main: 'index.html', paysheet: 'paysheet.html' } },
  },
})
