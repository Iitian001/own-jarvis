// A reporter for "node --test": one line of JSON per finished test, so server/improve can see that every file really ran.
export default async function* report(source) {
  for await (const e of source) {
    if (e.type !== 'test:pass' && e.type !== 'test:fail') continue; const d = e.data, err = d.details?.error, cause = err?.cause;
    yield `${JSON.stringify({ file: d.file ?? '', name: d.name, ok: e.type === 'test:pass' || !!d.todo, skip: !!d.skip || d.skip === '' || !!d.todo || d.todo === '', nesting: d.nesting, ms: Math.round(d.details?.duration_ms ?? 0), ...(e.type === 'test:fail' ? { why: String(cause?.message ?? cause ?? err?.message ?? 'failed').slice(0, 1500) } : {}) })}\n`;
  }
}
