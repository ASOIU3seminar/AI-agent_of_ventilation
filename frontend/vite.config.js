import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

function ollamaBridgePlugin() {
  const ollamaBase = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  return {
    name: 'ollama-bridge',
    configureServer(server) {
      server.middlewares.use('/ollama', async (req, res) => {
        const targetUrl = `${ollamaBase}${req.url || ''}`;
        try {
          const chunks = [];
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            for await (const chunk of req) chunks.push(chunk);
          }
          const upstream = await fetch(targetUrl, {
            method: req.method,
            headers: { 'content-type': req.headers['content-type'] || 'application/json' },
            body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
            signal: AbortSignal.timeout(req.url?.includes('/api/tags') ? 2000 : 90000)
          });
          res.statusCode = upstream.status;
          res.setHeader('content-type', upstream.headers.get('content-type') || 'application/json');
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.end(buf);
        } catch {
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({
            offline: true,
            models: [],
            error: `Локальная Ollama не отвечает на ${ollamaBase}`
          }));
        }
      });
    }
  };
}

export default defineConfig({
  plugins: [
    react(),
    ollamaBridgePlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: true,
        type: 'module'
      },
      includeAssets: ['icon.svg', 'favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'AI Ventilation — Проверка расчетов ИИ-агента ОВиК',
        short_name: 'HVAC AI',
        description: 'Рабочее место проверки расчетов ИИ-агента по вентиляции (СП 60.13330, СП 118.13330, СП 113.13330, ГОСТ 21.602)',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        lang: 'ru',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ],
  server: {
    host: '0.0.0.0',
    port: 7100,
    strictPort: true,
    allowedHosts: true
  }
});
