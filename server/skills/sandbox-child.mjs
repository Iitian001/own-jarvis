// Runs ONE self-made skill inside QuickJS (WebAssembly) in a process of its own. Plain JavaScript on purpose: no loader needed.
// The skill has no files, network, timers, modules or environment. Its only way out is call(tool, args), answered by the parent through the gate.
import { createInterface } from 'node:readline';
import { newQuickJSWASMModuleFromVariant, RELEASE_SYNC } from 'quickjs-emscripten';

const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const first = await lines.next(); if (first.done) process.exit(1);
const { code, args, cpuMs, memory } = JSON.parse(first.value);

const Q = await newQuickJSWASMModuleFromVariant(RELEASE_SYNC), rt = Q.newRuntime(); rt.setMemoryLimit(memory); rt.setMaxStackSize(512 * 1024);
let used = 0, since = 0; rt.setInterruptHandler(() => used + performance.now() - since > cpuMs);
const timed = (fn) => { since = performance.now(); try { return fn(); } finally { used += performance.now() - since; } };
const vm = rt.newContext(), waiting = new Map(); let n = 0;
const text = (h) => { try { const e = vm.dump(h); return e && typeof e === 'object' && 'message' in e ? `${e.name ?? 'Error'}: ${e.message}` : String(e); } catch { return 'error'; } };
const fail = (message) => { send({ t: 'end', ok: false, error: /interrupted$/.test(message) ? 'It ran too long.' : String(message).slice(0, 500) }); process.stdout.end(() => process.exit(0)); };
const pump = () => { const r = timed(() => rt.executePendingJobs(-1)); if (r.error) { const m = text(r.error); r.error.dispose(); fail(m); return false; } return true; };

// call() gives JSON text back, so nothing but plain data crosses the border.
const host = vm.newFunction('__call', (tool, json) => {
  const id = ++n, p = vm.newPromise(); if (n > 50) { const e = vm.newError('Too many calls.'); p.reject(e); e.dispose(); return p.handle; }
  waiting.set(id, p); send({ t: 'call', id, tool: vm.getString(tool), args: vm.getString(json) }); return p.handle;
});
vm.setProp(vm.global, '__call', host); host.dispose();
const boot = `import run from 'skill'; const c = globalThis.__call; delete globalThis.__call;
if (typeof run !== 'function') throw new Error('The skill must have: export default async function (args, call) { ... }');
globalThis.__out = (async () => JSON.stringify((await run(JSON.parse(globalThis.__args), async (tool, a) => JSON.parse(await c(String(tool), JSON.stringify(a ?? {}))))) ?? null))();`;
rt.setModuleLoader((name) => (name === 'skill' ? code : { error: new Error('A skill cannot import anything.') }));
const a = vm.newString(JSON.stringify(args ?? null)); vm.setProp(vm.global, '__args', a); a.dispose();
const r = timed(() => vm.evalCode(boot, 'boot.js', { type: 'module' })); if (r.error) { const m = text(r.error); fail(m); }
else if (pump()) {
  const state = () => { const h = vm.getProp(vm.global, '__out'), s = vm.getPromiseState(h); if (s.type === 'pending') return false; if (s.type === 'rejected') fail(text(s.error)); else if (vm.typeof(s.value) !== 'string') fail('The skill did not start correctly.'); else { send({ t: 'end', ok: true, json: vm.getString(s.value) }); process.stdout.end(() => process.exit(0)); } return true; };
  // A failed boot (for example a wrong import) shows up as a rejected module promise.
  const m = vm.getPromiseState(r.value);
  if (m.type === 'rejected') fail(text(m.error));
  else if (!state()) {
    if (!waiting.size) fail('The skill never finished.');
    else for await (const line of lines) {
      const x = JSON.parse(line), p = waiting.get(x.id); if (!p) continue; waiting.delete(x.id);
      if (x.ok) { const h = vm.newString(x.json); p.resolve(h); h.dispose(); } else { const h = vm.newError(String(x.error)); p.reject(h); h.dispose(); }
      if (!pump() || state()) break; if (!waiting.size) { fail('The skill never finished.'); break; }
    }
  }
}
