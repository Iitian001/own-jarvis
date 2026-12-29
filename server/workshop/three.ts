/** three.js as one ordinary script for pages of the workshop (kit/real.js). Pages open from a folder, where browsers refuse modules, so it is packed once and kept in memory. */
import path from 'node:path';
import type { Files } from './files.ts';

/** Where a page finds it. The agents never see its text and cannot change it. */
export const KIT = 'lib/three.js';
let packed: Promise<string> | undefined;
export const kit = (): Promise<string> => (packed ??= pack().catch((e: unknown) => { packed = undefined; throw e; }));
async function pack(): Promise<string> {
  const { build } = await import('vite'), root = path.join(import.meta.dirname, 'kit');
  const r = await build({ configFile: false, root, logLevel: 'silent', publicDir: false, define: { 'process.env.NODE_ENV': '"production"' }, build: { write: false, minify: true, target: 'es2022', lib: { entry: path.join(root, 'real.js'), formats: ['iife'], name: 'THREE', fileName: () => 'three.js' } } }), out = [r].flat()[0] as { output: { type: string; code?: string }[] }, code = out.output.find((x) => x.type === 'chunk')?.code;
  if (!code) throw new Error('three.js could not be packed.'); return `/* three.js, MIT licence, Copyright 2010-2026 three.js authors, https://threejs.org */\n${code}`;
}
/** Does a page of this project load it? */
export const wantsKit = (files: Files): boolean => Object.entries(files).some(([p, t]) => /\.html?$/i.test(p) && /<script\b[^>]*\bsrc\s*=\s*["'](?:\.\/)?(?:\.\.\/)*lib\/three\.js["']/i.test(t));
