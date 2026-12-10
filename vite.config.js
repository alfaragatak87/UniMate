import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

import { VitePWA } from 'vite-plugin-pwa'

export const WEB_DEVELOPMENT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' http://localhost:3000 ws://localhost:3000 ws://127.0.0.1:3000 https: wss:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-src 'none'",
].join('; ')

export const WEB_PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-src 'none'",
].join('; ')

export function createWebCspPlugin() {
  return {
    name: 'unimate-web-csp',
    order: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        if (context.server) return html
        return html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${WEB_PRODUCTION_CSP}" />`,
        )
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
    headers: {
      'Content-Security-Policy': WEB_DEVELOPMENT_CSP,
    },
  },
  plugins: [
    react(),
    createWebCspPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // woff2: font Plus Jakarta Sans dihost sendiri harus ikut cache offline, kalau tidak PWA offline jatuh ke font sistem.
        globPatterns: ['**/*.{js,css,html,woff2}']
      },
      devOptions: {
        enabled: true
      },
      manifest: {
        name: 'UniMate',
        short_name: 'UniMate',
        description: 'Pusat Komando Mahasiswa',
        lang: 'id',
        theme_color: '#6236de',
        background_color: '#ffffff',
        display: 'standalone',
        // Dibuka dari ikon langsung ke Dashboard (HashRouter).
        start_url: './#/dashboard',
        categories: ['education', 'productivity'],
        // 192 dan 512 diperlukan Chrome untuk menawarkan "Instal aplikasi"; maskable untuk ikon bulat Android.
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      }
    })
  ],
  build: {
    emptyOutDir: false,
  },
  base: './', // For Electron production builds
})

