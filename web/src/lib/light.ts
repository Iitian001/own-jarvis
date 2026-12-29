/** When is a camera ready, and one clean picture out of several. Nothing here needs a browser. */

/** How bright a picture is on the whole, 0 to 255. */
export const bright = (d: ArrayLike<number>): number => { let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i]! + d[i + 1]! + d[i + 2]!; return s / ((d.length / 4) * 3); };

/** Has the camera got used to the light? `last` keeps what was seen so far. The brightness has to stand still for a while, and not in the first moments: there it often rests once before it looks for a face and jumps. */
export function steady(last: number[], now: number, age: number): boolean {
  last.push(now); if (last.length > 4) last.shift(); return age > 1600 && last.length === 4 && Math.max(...last) - Math.min(...last) < 5;
}

/** The middle value of five pictures of the same size, point by point. */
export function middle(all: ArrayLike<number>[]): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(all[0]!.length), [a, b, c, d, e] = all as [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>, ArrayLike<number>, ArrayLike<number>];
  for (let i = 0; i < out.length; i++) { // the lowest and the highest of the first four can never be the middle of five
    const p = a[i]!, q = b[i]!, r = c[i]!, s = d[i]!, x = Math.max(Math.min(p, q), Math.min(r, s)), y = Math.min(Math.max(p, q), Math.max(r, s)), z = e[i]!; out[i] = Math.max(Math.min(x, y), Math.min(Math.max(x, y), z));
  }
  return out;
}
