// Turns a token stream into speakable chunks: the first two are cut early (a clause is enough) for low delay, later ones are sentences.
const ABBR = /\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e|etc|No|Jr|Sr|approx|a\.m|p\.m)\.$/i;
const HAS_WORD = /[\p{L}\p{N}]/u;

/** Strip what should be seen, not heard: code, links, markdown, emoji. */
export const speakable = (t: string) => t
  .replace(/```[\s\S]*?(?:```|$)/g, ' I have put the code on screen. ')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/https?:\/\/(?:www\.)?([^\s/)]+)\S*/g, '$1')
  .replace(/^\s{0,3}(?:#{1,6}|[-*+]|\d+\.)\s+/gm, '')
  .replace(/[*_~|>#]+/g, '')
  .replace(/\p{Extended_Pictographic}|\uFE0F/gu, '')
  .replace(/\s+/g, ' ').trim();

export class Chunker {
  private buf = ''; private count = 0;
  private emit: (sentence: string) => void;
  private firstMin: number; private min: number; private max: number;
  constructor(emit: (sentence: string) => void, { firstMin = 18, min = 30, max = 200 } = {}) {
    this.emit = emit; this.firstMin = firstMin; this.min = min; this.max = max;
  }
  push(token: string) {
    this.buf += token;
    for (;;) {
      if (((this.buf.match(/```/g) ?? []).length) % 2) return; // inside a code block: wait for its end
      this.buf = this.buf.replace(/```[\s\S]*?```/g, ' I have put the code on screen. ');
      const i = this.cut();
      if (i < 0) return;
      this.out(this.buf.slice(0, i)); this.buf = this.buf.slice(i);
    }
  }
  end() { this.out(this.buf); this.buf = ''; }
  private out(raw: string) { const s = speakable(raw); if (HAS_WORD.test(s)) { this.count++; this.emit(s); } }
  private cut(): number {
    const b = this.buf, first = this.count < 2; // the second chunk too: a short "Of course." must not be followed by a long wait
    const end = /[.!?…]+["')\]]*(?=\s)|\n+/g;
    for (let m; (m = end.exec(b));) {
      const e = m.index + m[0].length, s = b.slice(0, e);
      if (m[0][0] === '\n') return e;
      if (ABBR.test(s) || /(?:^|[\s.])\p{Lu}\.$/u.test(s) || /^\s*\d+\.$/.test(s)) continue;
      if (e >= (this.count === 0 ? 4 : first ? this.firstMin : this.min)) return e;
    }
    if (first || b.length > this.max) {
      const clause = /[,;:—](?=\s)/g; let last = -1;
      for (let m; (m = clause.exec(b));) { const e = m.index + 1; if (e >= (first ? this.firstMin : this.min)) { last = e; if (first) break; } }
      if (last > 0) return last;
      if (b.length > this.max) { const sp = b.lastIndexOf(' ', this.max); if (sp > 0) return sp; }
    }
    return -1;
  }
}
