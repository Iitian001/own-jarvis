import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** The speech detector looks for these two by name in one folder. They come with an npm package and hold nothing private, so they are part of the page. */
const vad = path.dirname(createRequire(import.meta.url).resolve('@ricky0123/vad-web')), vadPath = `assets/vad-${(JSON.parse(readFileSync(path.join(vad, '../package.json'), 'utf8')) as { version: string }).version}/`;
const vadFiles: Plugin = { name: 'vad-files', configureServer(s) { s.middlewares.use((q, r, next) => { const f = /^\/assets\/vad-[\d.]+\/(silero_vad_v5\.onnx|vad\.worklet\.bundle\.min\.js)$/.exec(q.url ?? '')?.[1]; if (!f) return next(); r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); r.end(readFileSync(path.join(vad, f))); }); }, generateBundle() { for (const f of ['silero_vad_v5.onnx', 'vad.worklet.bundle.min.js']) this.emitFile({ type: 'asset', fileName: vadPath + f, source: readFileSync(path.join(vad, f)) }); } };

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), vadFiles],
  define: { __VAD_FILES__: JSON.stringify('/' + vadPath) },
  worker: { format: 'es' },
  resolve: { alias: { '@shared': path.resolve(import.meta.dirname, '../shared') } },
  server: { fs: { allow: [path.resolve(import.meta.dirname, '..')] } },
  build: { outDir: process.env.JARVIS_WEB_DIST ?? 'dist', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
});
