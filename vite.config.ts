import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'
import { discoveryDocument } from './src/features/mcp/lib/discovery.ts'

// MCP (Claude, ChatGPT ulanishi): tashqi AI ilova OAuth manzillarini saytning
// ILDIZIDAN qidiradi (/.well-known/oauth-...). Bu yo'llar backendga emas,
// saytga keladi, shuning uchun hujjatlarni saytning o'zi beradi — ishlab
// chiqarishda ham (sayt `vite preview` orqali xizmat qiladi). Backendga
// uzatib bo'lmaydi: sayt konteyneri unga tashqi manzil orqali yeta olmaydi.
const mcpDiscovery = (site: string): Plugin => {
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    const doc = discoveryDocument(req.url || '', site)
    if (!doc) return next()
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.end(JSON.stringify(doc))
  }
  return {
    name: 'mcp-discovery',
    configureServer(server) {
      server.middlewares.use(serve)
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve)
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  const port = parseInt(env.VITE_PORT || '5173', 10)
  const isDev = mode === 'development'

  return {
    plugins: [
      tailwindcss(),
      react(),
      // Saytning ommaviy manzili backenddagi PUBLIC_URL bilan bir xil bo'lishi shart
      mcpDiscovery(env.VITE_PUBLIC_URL || 'https://gohotels.uz'),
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
          target: env.VITE_API_BASE || 'https://gohotel-gohotel-backend-lhyen5-ecceab-13-140-185-49.sslip.io',
          changeOrigin: true,
        },
      } : undefined,
    },
    preview: {
      port: parseInt(env.VITE_PORT || '5173', 10),
      host: true,
      allowedHosts: true,
    },
  }
})
