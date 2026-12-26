// A reporter for "node --test", used by scripts/test.mjs: one line of JSON for every step, at the moment it happens.
// So the one who waits sees which file runs now, and which files passed and failed so far is known at any moment, also when the run is stopped.
// Node says at once when a file starts and ends. The tests inside a file it reports in the order of the files: those of a later file only when the files before it are through.
import path from 'node:path';

const why = (e) => { const c = e?.cause ?? e; return String((c && typeof c === 'object' ? c.stack || c.message : c) ?? 'failed').slice(0, 3000); };
const out = (o) => `${JSON.stringify(o)}\n`;
export default async function* progress(source) {
  for await (const { type, data: d } of source) {
    // One file is one test at the top whose name is the file.
    const whole = !!d?.file && d.nesting === 0 && typeof d.name === 'string' && path.resolve(d.name) === path.resolve(d.file);
    if (type === 'test:dequeue') { if (whole) yield out({ t: 'start', file: d.file }); }
    else if (type === 'test:complete') {
      const e = d.details?.error, kind = e?.failureType ?? e?.cause?.failureType;
      if (whole) yield out({ t: 'done', file: d.file, ok: !!d.details?.passed, ...(e && kind !== 'subtestsFailed' ? { why: why(e) } : e ? { tests: true } : {}) });
      else if (d.details?.type !== 'suite') yield out({ t: 'test', file: d.file ?? '', name: d.name, ok: !!d.details?.passed || d.todo !== undefined, skip: d.skip !== undefined || d.todo !== undefined, ms: Math.round(d.details?.duration_ms ?? 0), ...(e && kind !== 'subtestsFailed' ? { why: why(e) } : {}) });
    }
    else if (type === 'test:stderr') yield out({ t: 'said', file: d.file ?? '', text: String(d.message).slice(0, 4000) });
    else if (type === 'test:summary') yield out(d.file ? { t: 'counts', file: d.file, counts: d.counts } : { t: 'end', counts: d.counts, ok: !!d.success });
  }
}
