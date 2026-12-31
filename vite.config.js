import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'

// npm run dev copies packages into a cache first. src/spanish is our own code, and a second copy of it
// would not know which language was picked, so leave it out.
const oneSpanish = {
  name: 'one-spanish',
  configResolved(c) { for (const o of [c.optimizeDeps, c.environments?.client?.optimizeDeps]) if (o?.include) o.include = o.include.filter((x) => !x.startsWith('@spanish')) },
}

export default defineConfig({
  // Pages are drawn through src/spanish, so they can be shown in Spanish.
  plugins: [react({ jsxImportSource: '@spanish' }), oneSpanish],
  resolve: { alias: { '@spanish': fileURLToPath(new URL('./src/spanish', import.meta.url)) } },
  build: {
    outDir: 'dist',
    sourcemap: false,
    // Two pages: the app, and the free pay calculator at /paysheet.
    rollupOptions: { input: { main: 'index.html', paysheet: 'paysheet.html' } },
  },
})
