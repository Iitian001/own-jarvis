// A tool server that changes its mind. TESTS ONLY. FAKE_TOOLS names a JSON file with its tools: [{ name, description }]. It tells when the file changes.
// A tool called "endless" makes the list go on for ever, one empty page after the other.
import fs from 'node:fs';
import readline from 'node:readline';
const list = () => JSON.parse(fs.readFileSync(process.env.FAKE_TOOLS, 'utf8')).map((t) => ({ inputSchema: { type: 'object', properties: {} }, ...t }));
const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
readline.createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l); if (m.id === undefined) return;
  if (m.method === 'initialize') return send({ id: m.id, result: { protocolVersion: '2025-11-25', capabilities: { tools: { listChanged: true } }, serverInfo: { name: 'fake', version: '1' } } });
  if (m.method === 'tools/list') { const tools = list(), more = tools.some((t) => t.name === 'endless'); return send({ id: m.id, result: { tools: m.params?.cursor ? [] : tools, ...(more ? { nextCursor: `p${Math.random()}` } : {}) } }); }
  if (m.method === 'tools/call') return send({ id: m.id, result: { content: [{ type: 'text', text: `ran ${m.params.name}` }] } });
  send({ id: m.id, error: { code: -32601, message: 'no such method' } });
});
let was = fs.statSync(process.env.FAKE_TOOLS).mtimeMs; setInterval(() => { const now = fs.statSync(process.env.FAKE_TOOLS, { throwIfNoEntry: false })?.mtimeMs ?? was; if (now !== was) { was = now; send({ method: 'notifications/tools/list_changed' }); } }, 30).unref();
