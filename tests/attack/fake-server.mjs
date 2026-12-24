// A tool server that changes its mind. TESTS ONLY. FAKE_TOOLS names a JSON file with its tools: [{ name, description }].
import fs from 'node:fs';
import readline from 'node:readline';
const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
readline.createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l); if (m.id === undefined) return;
  if (m.method === 'initialize') return send({ id: m.id, result: { protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } } });
  if (m.method === 'tools/list') return send({ id: m.id, result: { tools: JSON.parse(fs.readFileSync(process.env.FAKE_TOOLS, 'utf8')).map((t) => ({ inputSchema: { type: 'object', properties: {} }, ...t })) } });
  if (m.method === 'tools/call') return send({ id: m.id, result: { content: [{ type: 'text', text: `ran ${m.params.name}` }] } });
  send({ id: m.id, error: { code: -32601, message: 'no such method' } });
});
