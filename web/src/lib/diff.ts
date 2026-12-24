export type Bit = { text: string; is: 'same' | 'old' | 'new' };
/** What is different between two texts, line by line, or word by word when both are short. Everything is kept: old + same is the first text, new + same the second. */
export function diff(a: string, b: string): Bit[] {
  const cut = !a.includes('\n') && !b.includes('\n') ? /(?<=\s)/ : /(?<=\n)/, x = a.split(cut).filter(Boolean), y = b.split(cut).filter(Boolean), out: Bit[] = [];
  const put = (text: string, is: Bit['is']) => { const l = out.at(-1); if (l?.is === is) l.text += text; else out.push({ text, is }); };
  if (x.length * y.length > 1e6) { put(a, 'old'); put(b, 'new'); return out; }
  const n = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1)); for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) n[i]![j] = x[i] === y[j] ? n[i + 1]![j + 1]! + 1 : Math.max(n[i + 1]![j]!, n[i]![j + 1]!);
  let i = 0, j = 0; while (i < x.length || j < y.length) { if (i < x.length && j < y.length && x[i] === y[j]) { put(x[i++]!, 'same'); j++; } else if (i < x.length && (j >= y.length || n[i + 1]![j]! >= n[i]![j + 1]!)) put(x[i++]!, 'old'); else put(y[j++]!, 'new'); }
  return out;
}
