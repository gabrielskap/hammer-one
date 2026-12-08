import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = { '/api/pilot': env.HAMMER_PILOT_PROXY_URL || 'http://127.0.0.1:4300' }
  // O produto usa a API conectada. A demonstração local só entra com `--mode demo` ou VITE_HAMMER_DEMO=1.
  const demo = mode === 'demo' || env.VITE_HAMMER_DEMO === '1'
  const { version } = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version: string }
  return {
    base: './',
    define: { __HAMMER_DEMO__: JSON.stringify(demo), __HAMMER_VERSION__: JSON.stringify(version) },
    plugins: [react(), tailwindcss()],
    server: { proxy },
    preview: { proxy },
    build: {
      rollupOptions: {
        output: { manualChunks: { validation: ['zod'] } },
      },
    },
  }
})
