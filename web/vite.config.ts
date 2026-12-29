import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** The speech detector looks for these two by name in one folder. They come with an npm package and hold nothing private, so they are part of the page. */
const vad = path.dirname(createRequire(import.meta.url).resolve('@ricky0123/vad-web')), vadPath = `assets/vad-${(JSON.parse(readFileSync(path.join(vad, '../package.json'), 'utf8')) as { version: string }).version}/`;
const vadFiles: Plugin = { name: 'vad-files', configureServer(s) { s.middlewares.use((q, r, next) => { const f = /^\/assets\/vad-[\d.]+\/(silero_vad_v5\.onnx|vad\.worklet\.bundle\.min\.js)$/.exec(q.url ?? '')?.[1]; if (!f) return next(); r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); r.end(readFileSync(path.join(vad, f))); }); }, generateBundle() { for (const f of ['silero_vad_v5.onnx', 'vad.worklet.bundle.min.js']) this.emitFile({ type: 'asset', fileName: vadPath + f, source: readFileSync(path.join(vad, f)) }); } };

/** The part that finds a hand in a picture. It loads these two by name; they come with an npm package and are part of the page. */
const seer = path.dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision')), seerPath = `assets/hands-${(JSON.parse(readFileSync(path.join(seer, 'package.json'), 'utf8')) as { version: string }).version}/`, SEER = /^vision_wasm_module_internal\.(?:js|wasm)$/;
const handFiles: Plugin = { name: 'hand-files', configureServer(s) { s.middlewares.use((q, r, next) => { const f = /^\/assets\/hands-[\d.]+\/([\w.]+)$/.exec(q.url?.split('?')[0] ?? '')?.[1]; if (!f || !SEER.test(f)) return next(); r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'application/wasm'); r.end(readFileSync(path.join(seer, 'wasm', f))); }); }, generateBundle() { for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) this.emitFile({ type: 'asset', fileName: seerPath + f, source: readFileSync(path.join(seer, 'wasm', f)) }); } };

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), vadFiles, handFiles],
  define: { __VAD_FILES__: JSON.stringify('/' + vadPath), __HAND_FILES__: JSON.stringify('/' + seerPath) },
  worker: { format: 'es' },
  resolve: { alias: { '@shared': path.resolve(import.meta.dirname, '../shared') } },
  server: { fs: { allow: [path.resolve(import.meta.dirname, '..')] } },
  build: { outDir: process.env.JARVIS_WEB_DIST ?? 'dist', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
});
