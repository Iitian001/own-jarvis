// Tiny hand-rolled MCP stdio server (no SDK) with one read-only and one destructive tool.
import { createInterface } from "node:readline";
const out = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
const tools = [
  { name: "clock_in", description: "Read status", inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "delete_thing", description: "Deletes a thing", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { destructiveHint: true, readOnlyHint: false } }];
createInterface({ input: process.stdin }).on("line", (l) => {
  const m = JSON.parse(l);
  if (m.method === "initialize") out({ id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "jarvis", version: "1" } } });
  else if (m.method === "tools/list") out({ id: m.id, result: { tools } });
  else if (m.method === "tools/call") out({ id: m.id, result: { content: [{ type: "text", text: `mcp ${m.params.name} ran ${JSON.stringify(m.params.arguments ?? {})}` }] } });
  else if (m.id !== undefined) out({ id: m.id, error: { code: -32601, message: "no" } });
});
