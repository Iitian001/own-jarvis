import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { killTree } from '../core/safety.ts';

const win = process.platform === 'win32', MAX = 200_000;
/** A command can do anything the owner can, so it is always shown in full and always asks. Stop and the kill switch end it with everything it started. */
export function shellTool(ctx: ModuleContext): void {
  ctx.tools.register(defineTool({
    name: 'run_command', title: 'Run this command?', risk: 3, kind: 'shell', reversible: false, flow: { readsPrivate: true, returnsUntrusted: true, egress: true, persists: true }, timeoutMs: 620_000,
    description: `Run a ${win ? 'Windows PowerShell 5.1' : 'shell'} command. The owner always sees it and must agree. Use it only when no other tool can do the job. It cannot answer questions from the program.`,
    input: z.object({ command: z.string().min(1).max(20_000), folder: z.string().max(1000).optional().describe('full path, default is the home folder'), seconds: z.number().int().min(1).max(600).default(60) }),
    preview: (a) => `${a.command}\n\nIn folder: ${path.resolve(a.folder ?? os.homedir())}\nAt most ${a.seconds} seconds.`,
    run: (a, c) => new Promise<string>((ok, no) => {
      const cwd = path.resolve(a.folder ?? os.homedir()), exe = win ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : '/bin/sh';
      if (!fs.existsSync(cwd)) return no(new Error(`There is no folder "${cwd}".`)); const script = `$ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false; $OutputEncoding=[Console]::OutputEncoding\n${a.command}`;
      // The whole script goes in as one encoded argument: no quoting rules can change what the owner saw.
      const p = ctx.safety.track(spawn(exe, win ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-OutputFormat', 'Text', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')] : ['-c', a.command], { cwd, windowsHide: true, detached: !win, stdio: ['ignore', 'pipe', 'pipe'], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^JARVIS_|key|token|secret|passw|passphrase|credential/i.test(k))) }));
      let text = '', cut = false, why = ''; const add = (d: string) => { if (text.length < MAX) text += d; else cut = true; }; const end = (w: string) => { why ||= w; killTree(p); };
      p.stdout!.setEncoding('utf8').on('data', add); p.stderr!.setEncoding('utf8').on('data', add);
      const t = setTimeout(() => end(`I ended it after ${a.seconds} seconds.`), a.seconds * 1000), stop = () => end('It was stopped.'); c.signal.addEventListener('abort', stop, { once: true }); if (c.signal.aborted) stop();
      const tidy = () => { clearTimeout(t); c.signal.removeEventListener('abort', stop); };
      p.once('error', (e) => { tidy(); no(new Error(`The command could not start: ${e.message}`)); });
      p.once('close', (code) => { tidy(); ok(`${why ? why + '\n' : ''}Exit code ${code ?? 'none'}${cut ? ' (output shortened)' : ''}\n\n${text.trim() || '(no output)'}`); });
    }),
  }));
}
