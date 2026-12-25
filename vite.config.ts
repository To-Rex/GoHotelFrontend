import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  const port = parseInt(env.VITE_PORT || '5173', 10)
  const isDev = mode === 'development'
  const apiTarget = env.VITE_API_BASE || 'https://gohotel-gohotel-backend-lhyen5-ecceab-13-140-185-49.sslip.io'
  // MCP (Claude, ChatGPT ulanishi): tashqi AI ilova OAuth manzillarini
  // saytning ILDIZIDAN qidiradi (/.well-known/oauth-...). Ularni backend
  // beradi, shuning uchun sayt shu yo'llarni backendga uzatadi — ishlab
  // chiqarishda ham (sayt `vite preview` orqali xizmat qiladi).
  const wellKnownProxy = {
    '/.well-known/oauth-': { target: apiTarget, changeOrigin: true },
  }

  return {
    plugins: [
      tailwindcss(),
      react(),
      // PWA: brauzerda "O'rnatish" belgisi chiqadi, alohida oynada native
      // ilovadek ochiladi. Yangi deploy chiqsa service worker avtomatik
      // yangilanadi (autoUpdate) — foydalanuvchi doim so'nggi versiyani oladi.
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: 'GoHotel — Mehmonxona boshqaruv tizimi',
          short_name: 'GoHotel',
          description:
            "Mehmonxona, hostel va soatlik ijara uchun boshqaruv tizimi: jonli bandlov doskasi, kassa-smena nazorati, ombor va do'kon hisobi, hisobotlar.",
          lang: 'uz',
          categories: ['business', 'productivity'],
          start_url: '/',
          scope: '/',
          display: 'standalone',
          theme_color: '#2563eb',
          background_color: '#ffffff',
          icons: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // API so'rovlari hech qachon kesh/fallback ga tushmasligi kerak —
          // ular doim to'g'ridan-to'g'ri serverga boradi.
          navigateFallbackDenylist: [/^\/api/, /^\/\.well-known\//],
          // gz — OCR til fayli (eng.traineddata.gz): skaner offline'da ham ishlashi uchun
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,gz}'],
          // OpenCV document-edge/perspective modulini ham offline saqlash uchun.
          // U lazy chunk bo'lib faqat skaner ochilganda yuklanadi.
          maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        },
      })
    ],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      port,
      proxy: isDev ? {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
        ...wellKnownProxy,
      } : undefined,
    },
    preview: {
      port: parseInt(env.VITE_PORT || '5173', 10),
      host: true,
      allowedHosts: true,
      proxy: wellKnownProxy,
    },
  }
})
