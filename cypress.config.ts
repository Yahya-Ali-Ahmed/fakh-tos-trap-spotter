import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { defineConfig } from 'cypress';

const PORT = 4179;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

let staticServer: http.Server | null = null;

function ensureDistServer(): void {
  if (staticServer) return;
  staticServer = http.createServer((req, res) => {
    const cleanPath = (req.url ?? '/').split('?')[0] ?? '/';
    const rel = cleanPath === '/' ? 'sidepanel.html' : cleanPath.replace(/^\/+/, '');
    const fullPath = path.resolve(DIST_DIR, rel);
    if (!fullPath.startsWith(DIST_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
    fs.createReadStream(fullPath).pipe(res);
  });
  staticServer.listen(PORT, '127.0.0.1');
  staticServer.unref();
}

export default defineConfig({
  video: true,
  videoCompression: 20,
  screenshotOnRunFailure: true,
  viewportWidth: 520,
  viewportHeight: 840,
  e2e: {
    baseUrl: `http://127.0.0.1:${PORT}`,
    specPattern: 'cypress/e2e/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    setupNodeEvents(on, config) {
      ensureDistServer();
      on('after:run', () => {
        staticServer?.close();
        staticServer = null;
      });
      return config;
    },
  },
});
