import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = { '/api/pilot': env.HAMMER_PILOT_PROXY_URL || 'http://127.0.0.1:4300' }
  return {
    base: './',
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
