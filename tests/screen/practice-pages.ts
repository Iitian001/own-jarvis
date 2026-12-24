/** Three practice pages at the real addresses, for a real browser that a test started itself. Every request is answered here, so nothing reaches the internet. */
import fs from 'node:fs';
import path from 'node:path';
import type { BrowserContext } from 'playwright-core';

const FILE: Record<string, string> = { 'web.whatsapp.com': 'whatsapp', 'web.telegram.org': 'telegram', 'www.youtube.com': 'youtube' };
export async function practicePages(ctx: BrowserContext, now: { signedOut: boolean }): Promise<string[]> {
  const asked: string[] = []; await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url()), f = FILE[u.hostname]; asked.push(u.href); if (!f || r.request().resourceType() !== 'document') return r.fulfill({ status: f ? 404 : 200, contentType: 'text/html', body: '<title>News</title>' });
    return r.fulfill({ contentType: 'text/html', body: `<script>window.signedOut=${now.signedOut}</script>` + fs.readFileSync(path.join(import.meta.dirname, 'practice', f + '.html'), 'utf8') });
  }); return asked;
}
