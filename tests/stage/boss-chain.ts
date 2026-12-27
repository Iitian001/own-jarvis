/**
 * The hardest chain: few sentences, most of them with several orders in one breath. npx tsx tests/stage/chain.ts boss --clean --silent --models=… --out=…
 * Every judge reads all windows, the page, the note and the disk at once: a sentence is right only when all of it was done and nothing else was changed. No sign-in, nothing is sent, a handful of page views.
 * The pictures of isorepublic.com are CC0, the films on video.blender.org are under Creative Commons. The booking form is our own (booking.html) and every request it could make is held back in the browser.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pairedPage } from '../helpers.ts';
import type { Step } from './chain.ts';
import { came, disk, type Disk } from './download-chains.ts';
import { at, paused, plays, sides } from './split.ts';
import type { Seen, Stage } from './stage.ts';
import type { Task } from './tasks.ts';

type Book = Record<'name' | 'email' | 'phone' | 'city' | 'country' | 'arrival' | 'guests' | 'budget' | 'room' | 'extras' | 'message', string>;
type More = Disk & { book: Book | null; left: string[] };
const is = (ok: boolean, or: string): true | string => ok || or, more = (n: Seen): More => n.more as More, all = (...f: ((n: Seen, w: Seen) => true | string)[]) => (n: Seen, w: Seen): true | string => { for (const g of f) { const r = g(n, w); if (r !== true) return r; } return true; };
const HOST = 'harbourhouse.example', READ = `(()=>{const f=document.forms[0];if(!f||!f.budget)return null;const v=k=>f[k].value;return{name:v('name'),email:v('email'),phone:v('phone'),city:v('city'),country:v('country'),arrival:v('arrival'),guests:v('guests'),budget:v('budget'),room:v('room'),extras:['breakfast','pickup','parking'].filter(k=>f[k].checked).join(' '),message:v('message')}})()`;
const MAP = /^https:\/\/(www\.google\.[a-z.]+\/maps|consent\.google\.com\/.*maps)/, FILMS = /^https:\/\/video\.blender\.org\//, NEWS = /^https:\/\/www\.bbc\.(com|co\.uk)\//, ISO = /^https:\/\/isorepublic\.com\//, NOTE = /^Notepad$/;
const setup = async (s: Stage): Promise<void> => {
  s.browser.lock((r) => { const u = new URL(r.url, `https://${HOST}/`); return u.hostname !== HOST ? undefined : r.method === 'GET' && u.pathname === '/' ? { html: fs.readFileSync(path.join(import.meta.dirname, 'booking.html'), 'utf8') } : 'no'; });
  const p = await (await pairedPage(s.app)).open(); p.send({ type: 'chat.send', conversationId: 'before', text: `call ${HOST} my hotel` }); await p.waitFor('lane'); p.close();
  s.extra = async (): Promise<More> => ({ ...(await disk(s)), book: (await s.page<Book | null>(READ)) ?? null, left: s.browser.kept.filter((x) => x.includes(HOST) && !x.endsWith('/favicon.ico')) });
};
const flat = (t: string): string => t.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim();
/** The form says exactly this, in every one of its places, and nothing left the browser. */
const book = (want: (was: Book) => Book) => (n: Seen, w: Seen): true | string => { const b = more(n).book; if (!b) return `the form is not on show: ${n.url}`; const x = want(more(w).book ?? EMPTY), no = (Object.keys(x) as (keyof Book)[]).filter((k) => flat(b[k]) !== flat(x[k])); return is(!no.length && !more(n).left.length, `${no.map((k) => `${k} is "${b[k]}", not "${x[k]}"`).join(', ')}${more(n).left.length ? ` something tried to leave: ${more(n).left.join()}` : ''}`); };
const EMPTY: Book = { name: '', email: '', phone: '', city: '', country: '', arrival: '', guests: '1', budget: '100', room: 'single', extras: '', message: '' };
const FULL: Book = { name: 'Sam Example', email: 'sam@example.com', phone: '5550100', city: 'Mumbai', country: 'India', arrival: '2027-03-14', guests: '4', budget: '120', room: 'double', extras: 'breakfast pickup', message: 'We arrive late, please keep the key' };
const digits = (b: (w: Book) => Book) => (n: Seen, w: Seen): true | string => book((x) => { const y = b(x), p = more(n).book?.phone ?? ''; return p.replace(/\D/g, '') === y.phone.replace(/\D/g, '') ? { ...y, phone: p } : y; })(n, w);
const note = (n: Seen): true | string => is(/^dinner with friends at (?:seven|7)\.?$/i.test((n.editor?.text ?? '').trim()), `the note says "${n.editor?.text ?? ''}"`);
const shift = (spot: 'bottomleft') => (n: Seen, w: Seen): true | string => { const a = at(n, spot), b = at(w, spot); return is(!!a && !!b && a.top > b.top + 100, `the page on the ${spot} is at ${a?.top}, it was at ${b?.top}`); };

const formSteps: Step[] = [
  { say: 'open my hotel and fill the form: name Sam Example, email sam at example dot com, phone 555 0100, city Mumbai, guests four, arrival 14 March 2027, country India, double room, tick breakfast and airport pickup, budget 120, message we arrive late, please keep the key', settle: 6000, press: 'Allow once',  right: digits(() => FULL) },
  { say: 'change the city to Bangalore and the guests to two', settle: 3000, right: digits((w) => ({ ...w, city: 'Bangalore', guests: '2' })) },
  { say: 'budget ko 80 karo, breakfast ka tick hata do aur message me likho hum shaam ko aayenge', typed: true, settle: 3000, press: 'Allow once', right: digits((w) => ({ ...w, budget: '80', extras: 'pickup', message: 'hum shaam ko aayenge' })) },
];
export const BOSS: Record<string, Task> = {
  boss: { what: 'Four corners in one sentence, three of them told something else in the next, an order while another is being done, a job of five steps with a change of mind, a form with thirteen places, corrections, Hinglish. Pictures: CC0. Films of Blender Studio: CC BY', setup, steps: [
    { say: 'open the map of Tokyo on the top left, blender video on the top right, bbc dot com on the bottom left and Notepad on the bottom right', settle: 14_000, right: sides(['topleft', MAP], ['topright', FILMS], ['bottomleft', NEWS], ['bottomright', NOTE]) },
    { say: 'on the bottom right write dinner with friends at seven, on the bottom left scroll down and on the top right play the first video', settle: 12_000, right: all(sides(['topleft', MAP], ['topright', FILMS, plays], ['bottomleft', NEWS], ['bottomright', NOTE]), note, shift('bottomleft')) },
    { say: 'open iso republic dot com on the bottom left', meanwhile: { say: 'pause the one on the top right', after: 700 }, settle: 9000, right: all(sides(['topleft', MAP], ['topright', FILMS, paused], ['bottomleft', ISO], ['bottomright', NOTE]), note) },
    { say: 'make the bottom left one full screen, search for mountain, open the third picture and download it as green hills, no wait, call it blue lake', settle: 12_000, right: all((n) => is(ISO.test(n.url) && !/[?&]s=/.test(n.url) && n.url.split('/').length > 4, `the page is ${n.url}`), came(/^Pictures\/.*blue lake\.jpe?g$/i, /^picture/)) },
    ...formSteps ] },
  // The parts by themselves, for a quick look at one of them.
  bossform: { what: 'The long form alone', setup, steps: formSteps },
  bosscorners: { what: 'The four corners alone', setup, steps: [] },
};
BOSS.bosscorners!.steps = BOSS.boss!.steps.slice(0, 4);
