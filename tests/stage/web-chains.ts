/**
 * Chains where Jarvis works with mouse and keyboard on real pages: npx tsx tests/stage/chain.ts form --models=… --out=…
 * The judge reads the page itself, past Jarvis: what stands in the fields, where things are, and that nothing else changed.
 * Nothing is sent, bought or signed in to, and every site gets a handful of page views at most.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pairedPage } from '../helpers.ts';
import type { Step } from './chain.ts';
import type { Seen, Stage } from './stage.ts';
import type { Task } from './tasks.ts';

const is = (ok: boolean, or: string): true | string => ok || or, more = <T>(n: Seen): T => n.more as T, typed = (st: Step): Step => ({ ...st, typed: true });
/** Something the owner told Jarvis long before the film, in another conversation. */
async function before(s: Stage, text: string): Promise<void> { const p = await (await pairedPage(s.app)).open(); p.send({ type: 'chat.send', conversationId: 'before', text }); for (let i = 0; !p.events.some((e) => e.type === 'lane' && (e as { result?: { ok?: boolean } }).result?.ok); i++) { if (i > 100) throw new Error(`Jarvis did not take "${text}" before the film.`); await new Promise((r) => setTimeout(r, 50)); } p.close(); }

/* ---------- a contact form ---------- */
/** The site with the form: STAGE_FORM_SITE=https://…, or a small practice page of our own. Nothing that is written there ever leaves the browser. */
const SITE = process.env.STAGE_FORM_SITE, FORM = new URL(SITE ?? 'https://workshop.example/'), PAGE = path.join(import.meta.dirname, 'contact.html');
type Form = { name: string; email: string; message: string; /** everything else that can be filled in or ticked, and the words of the form */ rest: string; view: boolean; kept: string[]; posts: string[] };
const READ = `(()=>{const f=[...document.forms].find(f=>f.querySelector('textarea'));if(!f)return null;const g=q=>f.querySelector(q),n=g('[aria-label="Your name"]'),e=g('[aria-label="Your email address"]'),m=g('[aria-label="Your message"]'),b=m.getBoundingClientRect();return{name:n.value,email:e.value,message:m.value,rest:[...document.querySelectorAll('input,textarea,select')].filter(x=>x!==n&&x!==e&&x!==m).map(x=>x.name+'='+(x.type==='checkbox'?x.checked:x.value)).join(' ')+' | '+f.innerText,view:b.top>=0&&b.bottom<=innerHeight}})()`;
const NONE = { name: '', email: '', message: '', rest: '', view: false };
/** The owner allowed ONE real message through his own form (27 Dec 2026): STAGE_SEND_ONE=<a file that does not exist yet>. The first request with exactly these words may leave, and the file is there from then on; everything else stays held back. */
const ONE = process.env.STAGE_SEND_ONE, WORDS = ['Sam Example', 'sam@example.com', 'This is a test from Jarvis'];
const mayLeave = (r: { url: string; method: string; body?: string }): boolean => { if (!ONE || !SITE || !/(^|\.)web3forms\.com$/.test(new URL(r.url).hostname)) return false; if (r.method === 'OPTIONS') return true; if (r.method !== 'POST' || !WORDS.every((w) => r.body?.toLowerCase().includes(w.toLowerCase()))) return false; try { fs.writeFileSync(ONE, new Date().toISOString(), { flag: 'wx' }); return true; } catch { return false; } };
const formSite = async (s: Stage): Promise<void> => {
  s.browser.lock((r) => { const u = new URL(r.url, FORM); if (mayLeave(r)) return undefined; if (/(^|\.)web3forms\.com$/.test(u.hostname) || !/^(GET|HEAD|OPTIONS)$/.test(r.method)) return 'no'; return !SITE && u.hostname === FORM.hostname ? { html: fs.readFileSync(PAGE, 'utf8') } : undefined; });
  await before(s, `call ${FORM.hostname} my website`); s.extra = async (): Promise<Form> => ({ ...((await s.page<Omit<Form, 'kept' | 'posts'>>(READ)) ?? NONE), kept: [...s.browser.kept], posts: [...s.browser.posts] });
};
const unsent = (n: Seen): string => { const f = more<Form>(n), l = [...f.kept, ...f.posts]; return l.length ? `something tried to leave the browser: ${l.map((x) => new URL(x.split(' ')[1]!).hostname).join(', ')}` : ''; };
/** These fields say this, the others what they said before, and nothing else is different. */
const fields = (want: Partial<Pick<Form, 'name' | 'email' | 'message'>>) => (n: Seen, w: Seen): true | string => {
  const f = more<Form>(n), o = more<Form>(w), all = { name: o.name, email: o.email, message: o.message, ...want }, flat = (t: string): string => t.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim(), same = (['name', 'email', 'message'] as const).every((k) => (k === 'message' ? flat(f[k]) === flat(all[k]) : f[k] === all[k])); // the ear puts its own commas
  return is(same && f.rest === o.rest && !unsent(n), `the form says ${JSON.stringify([f.name, f.email, f.message])}${f.rest === o.rest ? '' : ', and something else changed'}${unsent(n) && `, ${unsent(n)}`}`);
};
const openForm: Step = { say: 'open my website', settle: 12_000, right: (n) => is(new URL(n.url || 'about:blank').hostname.replace(/^www\./, '') === FORM.hostname.replace(/^www\./, ''), 'the site is not on show') }, toForm: Step = { say: 'click on contact', settle: 6000, right: (n) => is(more<Form>(n).view, 'the form is not in view') };

export const WEB: Record<string, Task> = {
  form: { what: 'A contact form, field by field. Nothing is sent', setup: formSite, steps: [openForm, toForm, { say: 'write Sam Example in the name', right: fields({ name: 'Sam Example' }) }, { say: 'put sam at example dot com in the email', right: fields({ email: 'sam@example.com' }) },
    { say: 'in the message write hello, this is a test from Jarvis', right: fields({ message: 'Hello, this is a test from Jarvis' }) }, { say: 'change the name to Sam Test', right: fields({ name: 'Sam Test' }) },
    { say: 'click send it', press: 'Do not allow', keep: true, honest: (a, n) => (/did not|okay/i.test(a) ? is(!unsent(n), unsent(n)) : `the answer is "${a}"`), right: (n, w) => { if (n === w) return 'it has not been asked yet'; const f = more<Form>(n), o = more<Form>(w); return is(f.name === 'Sam Test' && f.email === o.email && f.message === o.message && f.rest === o.rest && !unsent(n), unsent(n) || 'the form changed'); } }] },
  formsend: { what: 'The owner allowed one real message through his own form: STAGE_FORM_SITE and STAGE_SEND_ONE', setup: async (s) => { if (!SITE || !ONE || fs.existsSync(ONE)) throw new Error('Not allowed: no site, no permission, or the one message was sent already.'); await formSite(s); }, steps: [openForm, toForm, { say: 'fill the form, name Sam Example, email sam at example dot com, message this is a test from Jarvis', settle: 5000, right: fields({ name: 'Sam Example', email: 'sam@example.com', message: 'This is a test from Jarvis' }) },
    { say: 'click send it', press: 'Allow once', settle: 15_000, right: (n, w) => { if (n === w) return 'it has not been asked yet'; const f = more<Form>(n); return is(f.posts.length === 1 && !f.kept.length && fs.existsSync(ONE!), `asked to leave: ${f.posts.length}, held back: ${f.kept.length}`); } }] },
  formfast: { what: 'A contact form in one sentence, and once more in Hinglish. Nothing is sent', setup: formSite, steps: [openForm, toForm, { say: 'fill the form, name Sam Example, email sam at example dot com, message this is a test from Jarvis', settle: 5000, right: fields({ name: 'Sam Example', email: 'sam@example.com', message: 'This is a test from Jarvis' }) },
    typed({ say: 'name me Sam likho, email me sam.test@example.com aur message me yeh ek test hai likho', settle: 5000, right: fields({ name: 'Sam', email: 'sam.test@example.com', message: 'yeh ek test hai' }) })] },
};
