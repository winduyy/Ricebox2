import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { resolve } from 'node:path'

// Arahkan /admin (tanpa .html) ke halaman admin terpisah saat development & preview
const adminRoute = () => {
  const rewrite = (req, _res, next) => {
    if (/^\/admin\/?(\?.*)?$/.test(req.url)) req.url = '/admin.html' + (req.url.split('?')[1] ? '?' + req.url.split('?')[1] : '')
    next()
  }
  return {
    name: 'admin-route',
    configureServer: (s) => { s.middlewares.use(rewrite) },
    configurePreviewServer: (s) => { s.middlewares.use(rewrite) },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), adminRoute()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),   // Toko (pelanggan)
        admin: resolve(import.meta.dirname, 'admin.html'),  // Panel admin
      },
    },
  },
})
