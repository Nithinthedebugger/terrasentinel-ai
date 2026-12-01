import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createServerApp, validateServerEnvironment } from './serverApp';
import { logEvent } from './src/utils/logger';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const envStatus = validateServerEnvironment();
  for (const warning of envStatus.warnings) {
    logEvent('warn', 'server', warning);
  }

  const app = createServerApp();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    logEvent('info', 'server', `TerraSentinel AI server running on http://0.0.0.0:${PORT}`, {
      port: PORT,
      geminiConfigured: envStatus.geminiConfigured,
    });
  });
}

void startServer();
