import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  server: {
    host: true,
    strictPort: true,
    port: 5173,
    allowedHosts: ['localhost', '127.0.0.1'],
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: true,
    port: 4173,
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('@noble/') || id.includes('jszip') || id.includes('js-sha256')) {
            return 'vendor-crypto'
          }
          if (id.includes('@mui/') || id.includes('@emotion/')) {
            return 'vendor-mui'
          }
          if (id.includes('recharts') || id.includes('chart.js') || id.includes('d3-')) {
            return 'vendor-charts'
          }
          return undefined
        },
      },
    },
  },
})
