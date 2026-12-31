/** Which part of a person is where in a picture: hair, skin, eyes, mouth, clothes, background. A small model on this computer looks (13 million numbers, 53 MB); it says where a face is and never whose. The mouth then gets colours of its own, and the close-up all of the hair. */
import fs from 'node:fs';
import type { Pixels } from './picture.ts';
import { resized } from './touch.ts';

export const PARTS = ['back', 'clothes', 'hair', 'skin', 'nose', 'mouth', 'eyes'] as const;
export type Part = (typeof PARTS)[number];
/** What the model calls them: 0 background, 1 skin, 2-3 brows, 4-5 eyes, 6 glasses, 7-8 ears, 9 earring, 10 nose, 11 inside of the mouth, 12-13 lips, 14 neck, 15 necklace, 16 clothes, 17 hair, 18 hat. */
const NAMES: Part[] = ['back', 'skin', 'eyes', 'eyes', 'eyes', 'eyes', 'eyes', 'skin', 'skin', 'skin', 'nose', 'mouth', 'mouth', 'mouth', 'skin', 'clothes', 'clothes', 'hair', 'clothes'];
export type Parts = { w: number; h: number; /** for each point the place in PARTS */ at: Uint8Array };
type Box = [number, number, number, number];
const N = 512;

/** The parts of the people in these face boxes (0 to 1); without a box the whole picture is looked at once. Undefined: no face is there. */
export async function partsOf(p: Pixels, faces: Box[], model: string): Promise<Parts | undefined> {
  const ort = await import('onnxruntime-web'), s = await ort.InferenceSession.create(fs.readFileSync(model), { executionProviders: ['wasm'], logSeverityLevel: 3 }), at = new Uint8Array(p.w * p.h), many = new Map<Part, number>();
  try {
    for (const [a, b, c, d] of faces.length ? faces : [[0, 0, 1, 1] as Box]) {
      // The model learned from heads that fill half of the picture, so it sees each face with as much around it.
      const fw = (c - a) * p.w, fh = (d - b) * p.h, r = faces.length ? Math.max(fw, fh) : Infinity, mx = ((a + c) / 2) * p.w, my = ((b + d) / 2) * p.h, x0 = Math.max(0, Math.round(mx - r)), y0 = Math.max(0, Math.round(my - r)), x1 = Math.min(p.w, Math.round(mx + r)), y1 = Math.min(p.h, Math.round(my + r)), w = x1 - x0, h = y1 - y0; if (w < 40 || h < 40) continue;
      const cut: Pixels = { w, h, data: new Uint8Array(w * h * 3) }; for (let y = 0; y < h; y++) cut.data.set(p.data.subarray(((y + y0) * p.w + x0) * 3, ((y + y0) * p.w + x1) * 3), y * w * 3);
      const q = resized(cut, N, N), v = new Float32Array(N * N * 3); for (let i = 0; i < N * N; i++) for (let k = 0; k < 3; k++) v[k * N * N + i] = (q.data[i * 3 + k]! / 255 - [.485, .456, .406][k]!) / [.229, .224, .225][k]!;
      const o = (await s.run({ [s.inputNames[0]!]: new ort.Tensor('float32', v, [1, 3, N, N]) }))[s.outputNames[0]!]!.data as Float32Array, best = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) { let m = -Infinity; for (let k = 0; k < NAMES.length; k++) if (o[k * N * N + i]! > m) { m = o[k * N * N + i]!; best[i] = k; } }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const name = NAMES[best[Math.floor((y * N) / h) * N + Math.floor((x * N) / w)]!]!; if (name === 'back') continue; many.set(name, (many.get(name) ?? 0) + 1); at[(y + y0) * p.w + x + x0] = PARTS.indexOf(name); }
    }
  } finally { await s.release(); }
  const share = (n: Part): number => (many.get(n) ?? 0) / Math.max(1, many.get('skin') ?? 0); return (many.get('skin') ?? 0) > p.w * p.h * .004 && share('eyes') > .01 && share('mouth') > .005 && share('nose') > .01 ? { w: p.w, h: p.h, at } : undefined; // a wall or a flower may look a little like skin, but has no eyes, nose and mouth
}
