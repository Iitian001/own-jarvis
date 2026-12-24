import { spawn, type ChildProcess } from 'node:child_process'; import { createInterface } from 'node:readline';
import type { Brain, BrainError, BrainEvent, TurnInput } from './contract.ts';
type Rpc = { id?: number | string; method?: string; params?: any; result?: any; error?: any };
export class CodexBrain implements Brain {
  id = 'codex'; label = 'ChatGPT (Codex)'; ownsLoop = true; ownsHistory = true;
  private p?: ChildProcess; private n = 0; private pend = new Map<number, (m: Rpc) => void>(); private subs = new Set<(m: Rpc) => void>(); private threads = new Map<string, string>(); stderr = '';
  constructor(private o: { bin: string; args?: string[]; env?: NodeJS.ProcessEnv; model?: string; modelProvider?: string; cwd: string }) {}
  private send(m: Rpc) { this.p!.stdin!.write(JSON.stringify(m) + '\n'); }
  async call(method: string, params: any = {}): Promise<any> { const id = ++this.n; return new Promise((ok, no) => { this.pend.set(id, m => m.error ? no(Object.assign(new Error(m.error.message), { rpc: m.error })) : ok(m.result)); this.send({ id, method, params }); }); }
  async start() { if (this.p) return; this.p = spawn(this.o.bin, ['app-server', ...(this.o.args ?? [])], { env: this.o.env, cwd: this.o.cwd, stdio: ['pipe', 'pipe', 'pipe'] }); this.p.stderr!.on('data', d => this.stderr += d);
    createInterface({ input: this.p.stdout! }).on('line', l => { const m: Rpc = JSON.parse(l); if (m.id !== undefined && !m.method) { this.pend.get(m.id as number)?.(m); this.pend.delete(m.id as number); } else this.subs.forEach(s => s(m)); });
    await this.call('initialize', { clientInfo: { name: 'jarvis', title: 'Jarvis', version: '0.1.0' }, capabilities: { experimentalApi: true, requestAttestation: false } }); this.send({ method: 'initialized' }); }
  async *run(t: TurnInput): AsyncGenerator<BrainEvent> {
    await this.start(); const q: (BrainEvent | null)[] = []; let wake = () => {}; const push = (e: BrainEvent | null) => { q.push(e); wake(); };
    let threadId = this.threads.get(t.conversationId), turnId = '';
    if (!threadId) { const r = await this.call('thread/start', { model: this.o.model, modelProvider: this.o.modelProvider, cwd: this.o.cwd, sandbox: 'read-only', approvalPolicy: 'on-request', baseInstructions: t.instructions, dynamicTools: t.tools.map(x => ({ type: 'function', name: x.name, description: x.description, inputSchema: x.inputSchema })) }); threadId = r.thread.id as string; this.threads.set(t.conversationId, threadId); }
    const sub = async (m: Rpc) => { const p = m.params ?? {}; if (p.threadId !== threadId) return;
      switch (m.method) {
        case 'item/agentMessage/delta': return push({ type: 'text', delta: p.delta });
        case 'item/reasoning/summaryTextDelta': case 'item/reasoning/textDelta': return push({ type: 'reasoning', delta: p.delta });
        case 'thread/tokenUsage/updated': return push({ type: 'usage', input: p.tokenUsage.last.inputTokens, output: p.tokenUsage.last.outputTokens });
        case 'item/tool/call': { push({ type: 'tool-start', callId: p.callId, name: p.tool, input: p.arguments }); const r = await t.runTool({ callId: p.callId, name: p.tool, input: p.arguments }, t.signal).catch(e => ({ ok: false, content: [{ type: 'text' as const, text: String(e) }] }));
          this.send({ id: m.id, result: { success: r.ok, contentItems: r.content.map(c => c.type === 'text' ? { type: 'inputText', text: c.text } : { type: 'inputImage', imageUrl: `data:${c.mediaType};base64,${c.data}` }) } }); return push({ type: 'tool-end', callId: p.callId, ok: r.ok }); }
        case 'item/commandExecution/requestApproval': case 'item/fileChange/requestApproval': { const ok = await t.approve({ title: m.method, detail: p }); return this.send({ id: m.id, result: { decision: ok ? 'accept' : 'decline' } }); }
        case 'turn/completed': { const s = p.turn.status; push({ type: 'end', reason: s === 'completed' ? 'done' : s === 'interrupted' ? 'aborted' : 'error', error: p.turn.error ? this.err(p.turn.error) : undefined }); return push(null); } }
      if (m.id !== undefined) this.send({ id: m.id, error: { code: -32601, message: 'not supported by Jarvis' } }); };
    this.subs.add(sub); const stop = () => { if (turnId) void this.call('turn/interrupt', { threadId, turnId }).catch(() => {}); };
    t.signal.addEventListener('abort', stop);
    try { const r = await this.call('turn/start', { threadId, effort: t.effort, input: t.input.map(b => b.type === 'text' ? { type: 'text', text: b.text, text_elements: [] } : { type: 'image', url: `data:${b.mediaType};base64,${b.data}` }) }); turnId = r.turn.id; if (t.signal.aborted) stop();
      for (;;) { while (!q.length) await new Promise<void>(r => wake = r); const e = q.shift()!; if (e === null) return; yield e; }
    } finally { this.subs.delete(sub); t.signal.removeEventListener('abort', stop); } }
  private err(e: any): BrainError { const i = e.codexErrorInfo; const k = typeof i === 'string' ? i : Object.keys(i ?? {})[0]; const http = typeof i === 'object' && i ? (Object.values(i)[0] as any)?.httpStatusCode : undefined;
    const map: any = { unauthorized: 'auth', usageLimitExceeded: 'quota', rateLimitExceeded: 'rate-limit', serverOverloaded: 'overloaded', contextWindowExceeded: 'context-too-long', modelNotFound: 'model-not-found', badRequest: 'bad-request', httpConnectionFailed: 'network', responseStreamConnectionFailed: 'network', responseStreamDisconnected: 'network', responseTooManyFailedAttempts: 'network' }; return { kind: map[k] ?? 'unknown', message: e.message, status: http, providerId: 'codex' }; }
  async dispose() { this.p?.kill(); }
}
