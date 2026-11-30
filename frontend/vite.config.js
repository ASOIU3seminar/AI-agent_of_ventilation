import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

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
  plugins: [react(), ollamaBridgePlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true
  }
})
