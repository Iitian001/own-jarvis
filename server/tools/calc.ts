const FN: Record<string, (...a: number[]) => number> = { sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, log: Math.log10, log2: Math.log2, ln: Math.log, exp: Math.exp, min: Math.min, max: Math.max };
/** A small calculator. It never runs code. */
export function calculate(src: string): string {
  const s = src.toLowerCase().replace(/×|(?<=[\d)]\s*)x(?=\s*[\d(])/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\*\*/g, '^').replace(/(\d),(?=\d{3}(\D|$))/g, '$1').replace(/%\s*of\b/g, '%*'), t = s.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z]+\d?|[-+*/^%(),!]|\S/g) ?? []; let i = 0;
  const bad = () => new Error(`I cannot calculate "${src}".`), eat = (x: string) => { if (t[i] !== x) throw bad(); i++; };
  const sum = (): number => { let v = mul(); while (t[i] === '+' || t[i] === '-') { const op = t[i++], at = i, r = mul(), pct = t[i - 1] === '%' && i - at === 2; v = op === '+' ? v + (pct ? v * r : r) : v - (pct ? v * r : r); } return v; }; // 200 + 10% = 220
  const mul = (): number => { let v = neg(); for (;;) { if (t[i] === '*') { i++; v *= neg(); } else if (t[i] === '/') { i++; const d = neg(); if (d === 0) throw new Error('Dividing by zero has no answer.'); v /= d; } else if (t[i] === 'mod') { i++; v %= neg(); } else return v; } };
  const neg = (): number => (t[i] === '-' ? (i++, -neg()) : t[i] === '+' ? (i++, neg()) : pow());
  const pow = (): number => { const b = post(); if (t[i] === '^') { i++; return b ** neg(); } return b; };
  const post = (): number => { let v = atom(); for (;;) { if (t[i] === '%') { i++; v /= 100; } else if (t[i] === '!') { i++; if (v < 0 || v > 170 || !Number.isInteger(v)) throw bad(); let r = 1; for (let k = 2; k <= v; k++) r *= k; v = r; } else return v; } };
  const atom = (): number => {
    const x = t[i++]; if (x === undefined) throw bad(); if (x === '(') { const v = sum(); eat(')'); return v; } if (/^[\d.]/.test(x)) return Number(x); if (x === 'pi') return Math.PI; if (x === 'e') return Math.E;
    const f = Object.hasOwn(FN, x) ? FN[x] : undefined; if (!f) throw bad(); eat('('); const a = [sum()]; while (t[i] === ',') { i++; a.push(sum()); } eat(')'); return f(...a);
  };
  const v = sum(); if (i !== t.length || !Number.isFinite(v)) throw bad(); return String(Number(v.toPrecision(14)));
}
