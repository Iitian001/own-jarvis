import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  worker: { format: 'es' },
  resolve: { alias: { '@shared': path.resolve(import.meta.dirname, '../shared') } },
  server: { fs: { allow: [path.resolve(import.meta.dirname, '..')] } },
  build: { outDir: process.env.JARVIS_WEB_DIST ?? 'dist', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0 },
});
