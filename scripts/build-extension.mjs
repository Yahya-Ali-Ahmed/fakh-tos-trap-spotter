import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';

const root = process.cwd();
const distDir = path.resolve(root, 'dist');

fs.rmSync(distDir, { recursive: true, force: true });

// 1. Build HTML UI pages (sidepanel.html + options.html) with standard Vite multi-entry
await build({
  configFile: false,
  root,
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        sidepanel: path.resolve(root, 'sidepanel.html'),
        options: path.resolve(root, 'options.html'),
      },
    },
  },
});

// 2. Build background service worker as self-contained ES module
await build({
  configFile: false,
  root,
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: path.resolve(root, 'src/extension/background.ts'),
      name: 'FakhBackground',
      formats: ['es'],
      fileName: () => 'background.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});

// 3. Build content script as self-contained IIFE (content scripts cannot use ES import syntax reliably across pages)
await build({
  configFile: false,
  root,
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: path.resolve(root, 'src/extension/content.ts'),
      name: 'FakhContent',
      formats: ['iife'],
      fileName: () => 'content.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});

// 4. Ensure public assets (manifest.json, icons) are in dist/
const publicDir = path.resolve(root, 'public');
if (fs.existsSync(publicDir)) {
  fs.cpSync(publicDir, distDir, { recursive: true });
}

console.log('Extension built cleanly into dist/');
