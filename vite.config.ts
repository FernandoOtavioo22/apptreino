/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const versao = process.env.npm_package_version ?? '0'

export default defineConfig({
  define: { __VERSAO__: JSON.stringify(versao) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // "prompt": a versão nova espera; nunca recarrega sozinha no meio do treino.
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'favicon.png'],
      manifest: {
        id: '/',
        name: 'Caderno de treino',
        short_name: 'Treino',
        description: 'Registro pessoal de musculação',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0d1122',
        theme_color: '#0d1122',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,woff2,webmanifest}'], navigateFallback: 'index.html' },
    }),
  ],
  test: { include: ['testes/**/*.test.ts'], setupFiles: ['testes/preparo.ts'], env: { TZ: 'America/Sao_Paulo' } },
})
