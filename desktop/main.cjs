const { app, BrowserWindow, shell, Menu } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const OLLAMA_HOST = process.env.OLLAMA_HOST || '127.0.0.1';
const OLLAMA_PORT = Number(process.env.OLLAMA_PORT || 11434);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf'
};

function resolveWebRoot() {
  const packagedWeb = path.join(__dirname, 'web');
  if (fs.existsSync(path.join(packagedWeb, 'index.html'))) {
    return packagedWeb;
  }
  const devDist = path.join(__dirname, '..', 'frontend', 'dist');
  if (fs.existsSync(path.join(devDist, 'index.html'))) {
    return devDist;
  }
  throw new Error('Собранный бандл frontend/dist не найден. Выполните "npm run build" в корне проекта.');
}

function proxyToOllama(req, res) {
  const targetPath = req.url.replace(/^\/ollama/, '') || '/';
  const proxyReq = http.request(
    {
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: targetPath,
      method: req.method,
      headers: {
        ...req.headers,
        host: `${OLLAMA_HOST}:${OLLAMA_PORT}`
      }
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 200, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          offline: true,
          models: [],
          error: `Локальный сервер Ollama недоступен (${OLLAMA_HOST}:${OLLAMA_PORT})`
        })
      );
    }
  });

  req.pipe(proxyReq);
}

function startLocalServer(webRoot) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.url && req.url.startsWith('/ollama')) {
        return proxyToOllama(req, res);
      }

      const cleanUrl = (req.url || '/').split('?')[0];
      const safeRelative = path.normalize(cleanUrl).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(webRoot, safeRelative === '/' ? 'index.html' : safeRelative);

      if (!filePath.startsWith(webRoot)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(webRoot, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000'
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

let localServer = null;

async function createMainWindow() {
  const webRoot = resolveWebRoot();
  const started = await startLocalServer(webRoot);
  localServer = started.server;

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#FFFFFF',
    title: 'AI Agent of Ventilation — Проверка расчетов ИИ-агента ОВиК',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  // Внешние ссылки на официальные нормативы (docs.cntd.ru, garant.ru, consultant.ru) открываем в системном браузере
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.loadURL(`http://127.0.0.1:${started.port}`);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createMainWindow().catch((err) => {
    console.error('[AI Agent of Ventilation Desktop]', err.message);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  if (localServer) {
    localServer.close();
    localServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
