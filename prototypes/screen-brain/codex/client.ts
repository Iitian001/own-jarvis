/**
 * Minimal, dependency-free client for `codex app-server` over stdio (JSONL, JSON-RPC 2.0 without the "jsonrpc" field).
 * Tested against @openai/codex 0.180.0. Types come from `codex app-server generate-ts --experimental`.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import { EventEmitter } from "node:events";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { InitializeResponse } from "../../chatgpt-auth/schema-experimental/InitializeResponse.js";
import type { ServerNotification } from "../../chatgpt-auth/schema-experimental/ServerNotification.js";

const require = createRequire(import.meta.url);
const TARGETS: Record<string, [pkg: string, triple: string]> = {
  "linux-x64": ["@openai/codex-linux-x64", "x86_64-unknown-linux-musl"],
  "linux-arm64": ["@openai/codex-linux-arm64", "aarch64-unknown-linux-musl"],
  "darwin-x64": ["@openai/codex-darwin-x64", "x86_64-apple-darwin"],
  "darwin-arm64": ["@openai/codex-darwin-arm64", "aarch64-apple-darwin"],
  "win32-x64": ["@openai/codex-win32-x64", "x86_64-pc-windows-msvc"],
  "win32-arm64": ["@openai/codex-win32-arm64", "aarch64-pc-windows-msvc"],
};

/** Spawn the native binary directly: no shell, no .cmd shim on Windows, signals reach the real process. */
export function resolveCodexBinary(): string {
  if (process.env.CODEX_BIN) return process.env.CODEX_BIN;
  const target = TARGETS[`${process.platform}-${process.arch}`];
  if (!target) throw new Error(`Codex has no build for ${process.platform}-${process.arch}`);
  const [pkg, triple] = target;
  // The platform package is an optional dependency of @openai/codex; resolve from there so pnpm works too.
  const from = createRequire(require.resolve("@openai/codex/package.json"));
  const file = path.join(path.dirname(from.resolve(`${pkg}/package.json`)), "vendor", triple, "bin",
    process.platform === "win32" ? "codex.exe" : "codex");
  if (!existsSync(file)) throw new Error(`Codex binary missing at ${file}. Reinstall without --omit=optional.`);
  return file;
}

export class RpcError extends Error {
  constructor(readonly code: number, message: string, readonly data?: unknown) { super(message); }
}
export type ServerRequestHandler = (params: any, ctx: { method: string; id: number | string }) => Promise<unknown> | unknown;

export interface CodexOptions {
  codexHome: string;
  client: { name: string; title: string; version: string };
  /**
   * Written to $CODEX_HOME/config.toml as dotted keys. Preferred over `-c`: that flag is marked deprecated and exits(1)
   * on fields it does not know, while config.toml ignores them, so a Codex upgrade cannot brick startup.
   */
  config?: Record<string, string | number | boolean | string[]>;
  extraArgs?: string[];
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  /** Write a wire transcript (tokens and login codes redacted). */
  transcript?: string;
}

const redact = (line: string) => line
  .replace(/"(accessToken|access_token|refresh_token|id_token|apiKey|userCode)":"[^"]*"/g, '"$1":"<redacted>"')
  .replace(/([?&](?:state|code_challenge)=)[^&"]+/g, "$1<redacted>");

export class CodexAppServer extends EventEmitter {
  private child!: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private pending = new Map<number | string, { resolve: (v: any) => void; reject: (e: Error) => void; method: string }>();
  private handlers = new Map<string, ServerRequestHandler>();
  private exited = false;
  info!: InitializeResponse;
  stderrTail = "";

  constructor(private readonly opts: CodexOptions) { super(); this.setMaxListeners(0); }

  async start(): Promise<InitializeResponse> {
    const { opts } = this;
    if (opts.transcript) writeFileSync(opts.transcript, "");
    const args = ["app-server", "--listen", "stdio://", ...(opts.extraArgs ?? [])];
    mkdirSync(opts.codexHome, { recursive: true, mode: 0o700 });
    writeFileSync(path.join(opts.codexHome, "config.toml"),
      Object.entries(opts.config ?? {}).map(([k, v]) => `${k} = ${JSON.stringify(v)}\n`).join(""), { mode: 0o600 });
    this.child = spawn(resolveCodexBinary(), args, {
      cwd: opts.cwd, env: { ...process.env, ...opts.env, CODEX_HOME: opts.codexHome }, stdio: "pipe", windowsHide: true,
    });
    this.child.stderr.on("data", (d) => { this.stderrTail = (this.stderrTail + d).slice(-8000); });
    this.child.stdin.on("error", () => {});
    this.child.on("error", (e) => this.failAll(e));
    this.child.on("exit", (code, signal) => {
      this.exited = true;
      this.failAll(new Error(`codex app-server exited (${code ?? signal})\n${this.stderrTail}`));
      this.emit("exit", { code, signal });
    });
    createInterface({ input: this.child.stdout, crlfDelay: Infinity }).on("line", (l) => this.onLine(l));
    this.info = await this.request<InitializeResponse>("initialize", {
      clientInfo: opts.client,
      capabilities: { experimentalApi: true, requestAttestation: false },
    });
    this.notify("initialized");
    return this.info;
  }

  request<T = any>(method: string, params?: unknown): Promise<T> {
    if (this.exited) return Promise.reject(new Error("codex app-server is not running"));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => { this.pending.set(id, { resolve, reject, method }); this.send({ method, id, params }); });
  }
  notify(method: string, params?: unknown) { this.send(params === undefined ? { method } : { method, params }); }
  /** Handle a server -> client request: approvals, dynamic tool calls, elicitations. */
  handle(method: string, fn: ServerRequestHandler) { this.handlers.set(method, fn); return this; }
  onNotification(fn: (n: ServerNotification) => void) { this.on("notification", fn); return () => this.off("notification", fn); }
  waitFor(method: string, match: (p: any) => boolean = () => true, ms = 60_000): Promise<any> {
    return new Promise((resolve, reject) => {
      const done = (f: () => void) => { clearTimeout(t); off(); this.off("exit", dead); f(); };
      const off = this.onNotification((n: any) => { if (n.method === method && match(n.params)) done(() => resolve(n.params)); });
      const dead = () => done(() => reject(new Error("app-server exited")));
      const t = setTimeout(() => done(() => reject(new Error(`timeout waiting for ${method}`))), ms);
      this.on("exit", dead);
    });
  }

  /** Closing stdin is the clean shutdown signal; fall back to killing our own child. */
  async stop(ms = 5000): Promise<{ code: number | null; signal: string | null; ms: number }> {
    if (this.exited) return { code: this.child.exitCode, signal: this.child.signalCode, ms: 0 };
    const t0 = Date.now();
    const gone = new Promise<any>((r) => this.child.once("exit", (code, signal) => r({ code, signal, ms: Date.now() - t0 })));
    this.child.stdin.end();
    const timer = setTimeout(() => this.child.kill(), ms);
    return gone.finally(() => clearTimeout(timer));
  }

  private send(msg: object) {
    const line = JSON.stringify(msg);
    this.log("C->S", line);
    this.child.stdin.write(line + "\n");
  }
  private log(dir: string, line: string) { if (this.opts.transcript) appendFileSync(this.opts.transcript, `${dir} ${redact(line)}\n`); }
  private failAll(e: Error) { for (const p of this.pending.values()) p.reject(e); this.pending.clear(); }

  private onLine(line: string) {
    if (!line.trim()) return;
    this.log("S->C", line);
    let m: any;
    try { m = JSON.parse(line); } catch { return; }
    if (m.method && m.id !== undefined) return void this.serve(m);
    if (m.method) return void this.emit("notification", m);
    const p = this.pending.get(m.id);
    if (!p) return;
    this.pending.delete(m.id);
    if (m.error) p.reject(new RpcError(m.error.code, `${p.method}: ${m.error.message}`, m.error.data)); else p.resolve(m.result);
  }
  private async serve(m: any) {
    const fn = this.handlers.get(m.method);
    // Fail closed: anything we do not explicitly handle is refused.
    if (!fn) return this.send({ id: m.id, error: { code: -32601, message: `unhandled ${m.method}` } });
    try { this.send({ id: m.id, result: await fn(m.params, { method: m.method, id: m.id }) }); }
    catch (e) { this.send({ id: m.id, error: { code: -32000, message: e instanceof Error ? e.message : String(e) } }); }
  }
}
