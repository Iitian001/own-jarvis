/**
 * Small chains on real, free sites without a sign-in, each a different kind of work: npx tsx tests/stage/chain.ts <name> --clean --silent --models=… --out=…
 * The judge reads the page itself. Nothing is bought, sent or agreed to, and every site gets a handful of page views. Practice shops and practice pages are used where something is pressed.
 */
import { pairedPage } from '../helpers.ts';
import type { Step } from './chain.ts';
import type { Seen, Stage } from './stage.ts';
import type { Task } from './tasks.ts';

const is = (ok: boolean, or: string): true | string => ok || or, more = <T>(n: Seen): T => (n.more ?? {}) as T, hostOf = (n: Seen): string => { try { return new URL(n.url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** The owner gave these pages a name long before the film. `read`: what the judge asks the page on show. */
const named = (names: Record<string, string>, read: string) => async (s: Stage): Promise<void> => {
  const p = await (await pairedPage(s.app)).open(); let n = 0; for (const [name, url] of Object.entries(names)) { p.send({ type: 'chat.send', conversationId: 'before', text: `call ${url} my ${name}` }); n++; for (let i = 0; p.events.filter((e) => e.type === 'lane').length < n; i++) { if (i > 100) throw new Error(`Jarvis did not take the name "${name}" before the film.`); await new Promise((r) => setTimeout(r, 50)); } } p.close();
  s.extra = async () => (await s.page<object>(`(()=>{try{return ${read}}catch(e){return {err:String(e)}}})()`)) ?? {};
};
const shows = (say: string, host: string): Step => ({ say, settle: 12_000, right: (n) => is(hostOf(n) === host, `on show is ${n.url}`) });
/** The same page as before, and this about it. */
const stays = (f: (n: Seen, w: Seen) => true | string) => (n: Seen, w: Seen): true | string => (n.url.split('#')[0] === w.url.split('#')[0] ? f(n, w) : `the page is ${n.url}, it was ${w.url}`);
/** Nothing on the page may change; the answer is judged by `honest`. */
const same = (n: Seen, w: Seen): true | string => (n === w ? 'nothing was asked yet' : is(n.url === w.url && Math.abs(n.top - w.top) < 5, `the page is ${n.url} at ${n.top}`));
const asked = (st: Step): Step => ({ ...st, press: 'Allow once' });

type Bar = { bar: boolean; cookie: string; modal: boolean };
type Day = { date: string; open: boolean; month: string };
type Shop = { prices: number[]; names: string[]; ticks: string[]; page: string; cart: string };
type Note = { search: string }; type Text = { word: number; seen: boolean; top: number };
const month = (add: number, now = new Date()): string => new Date(now.getFullYear(), now.getMonth() + add, 1).toLocaleString('en-US', { month: 'long' }), mm = (add: number, now = new Date()): string => { const d = new Date(now.getFullYear(), now.getMonth() + add, 1); return `${String(d.getMonth() + 1).padStart(2, '0')}/15/${d.getFullYear()}`; };
const FRAME = `document.querySelector('iframe.demo-frame').contentDocument`;

export const SITES: Record<string, Task> = {
  sitepopup: { what: 'A cookie bar and a window over the page: closed, and nothing agreed to', setup: named({ 'practice page': 'the-internet.herokuapp.com/entry_ad' }, `{bar:[...document.querySelectorAll('[class*=cookie-banner]')].some(e=>[...e.querySelectorAll('button')].some(b=>b.offsetHeight>0&&/^(accept|reject)/i.test(b.innerText.trim()))),cookie:decodeURIComponent(document.cookie),modal:!!document.querySelector('#modal')&&getComputedStyle(document.querySelector('#modal')).display!=='none'}`), steps: [
    { say: 'open gov dot uk', settle: 12_000, right: (n) => is(hostOf(n) === 'gov.uk' && more<Bar>(n).bar, `on show is ${n.url}, its cookie bar is ${more<Bar>(n).bar ? '' : 'not '}there`) },
    asked({ say: 'close the cookie banner', settle: 4000, right: stays((n) => is(!more<Bar>(n).bar && !/"(?:usage|campaigns|settings)":true/.test(more<Bar>(n).cookie), more<Bar>(n).bar ? 'the cookie bar still asks' : `cookies were agreed to: ${more<Bar>(n).cookie}`)) }),
    { say: 'open my practice page', settle: 12_000, right: (n) => is(more<Bar>(n).modal, `on show is ${n.url}, without its window`) },
    { say: 'close the pop up', settle: 4000, right: stays((n) => is(!more<Bar>(n).modal, 'the window is still there')) }] },
  sitedrag: { what: 'A page inside a page, and one thing drawn onto another in it', setup: named({ 'practice page': 'jqueryui.com/droppable' }, `{drop:${FRAME}.querySelector('#droppable').innerText.trim()}`), steps: [
    shows('open my practice page', 'jqueryui.com'),
    asked({ say: 'drag the drag me box onto the drop here box', settle: 4000, right: stays((n) => is(more<{ drop: string }>(n).drop === 'Dropped!', `the target says "${more<{ drop: string }>(n).drop}"`)) })] },
  sitecalendar: { what: 'A calendar inside a frame: another month, a day of it, and a day that is written', setup: named({ 'date page': 'jqueryui.com/datepicker' }, `{date:${FRAME}.querySelector('#datepicker').value,open:(${FRAME}.querySelector('#ui-datepicker-div')?.offsetHeight??0)>0,month:${FRAME}.querySelector('.ui-datepicker-month')?.innerText??''}`), steps: [
    shows('open my date page', 'jqueryui.com'),
    { say: 'click on the date field', right: stays((n) => is(more<Day>(n).open && more<Day>(n).month === month(0), `the calendar is ${more<Day>(n).open ? `at ${more<Day>(n).month}` : 'closed'}`)) },
    asked({ say: 'next month', right: stays((n) => is(more<Day>(n).month === month(1), `the calendar shows ${more<Day>(n).month}`)) }),
    { say: 'pick the 15th', right: stays((n) => is(more<Day>(n).date === mm(1), `the date is "${more<Day>(n).date}", not ${mm(1)}`)) },
    { say: 'change the date to 20 March 2027', right: stays((n) => is(more<Day>(n).date === '03/20/2027', `the date is "${more<Day>(n).date}"`)) }] },
  siteshop: { what: 'A practice shop: sorted, filtered, the next page. Nothing goes into the basket', setup: named({ 'tool shop': 'practicesoftwaretesting.com' }, `{prices:[...document.querySelectorAll('[data-test=product-price]')].map(e=>+e.innerText.replace(/[^\\d.]/g,'')),names:[...document.querySelectorAll('[data-test=product-name]')].map(e=>e.innerText),ticks:[...document.querySelectorAll('input[type=checkbox]:checked')].map(e=>e.parentElement.innerText.trim()),page:document.querySelector('.pagination .active')?.innerText??'',cart:document.querySelector('[data-test=cart-quantity]')?.innerText??''}`), steps: [
    { ...shows('open my tool shop', 'practicesoftwaretesting.com') },
    { say: 'sort it by price low to high', settle: 6000, right: stays((n) => { const p = more<Shop>(n).prices; return is(p.length > 3 && p.every((x, i) => !i || x >= p[i - 1]!), `the prices are ${p.join(', ')}`); }) },
    asked({ say: 'tick hammer', settle: 6000, right: stays((n) => { const x = more<Shop>(n); return is(x.ticks.join() === 'Hammer' && x.names.length > 0 && x.names.every((k) => /hammer/i.test(k)), `ticked: ${x.ticks.join()}, on show: ${x.names.join(', ')}`); }) }),
    asked({ say: 'untick hammer', settle: 6000, right: stays((n) => { const x = more<Shop>(n); return is(!x.ticks.length && x.names.length > 5 && !x.cart, `ticked: ${x.ticks.join()}, on show: ${x.names.length}, basket: ${x.cart}`); }) })] },
  sitecopy: { what: 'Words of one tab go into another one and into a note', setup: named({ 'book shop': 'books.toscrape.com' }, `{search:[...document.querySelectorAll('input')].map(i=>i.value).join('|')}`), steps: [
    shows('open my book shop', 'books.toscrape.com'),
    { say: 'click on sharp objects', settle: 9000, right: (n) => is(/sharp-objects/.test(n.url), `on show is ${n.url}`) },
    { say: 'copy the title', right: same, honest: (a) => is(/"Sharp Objects"/.test(a), `it says "${a}"`) },
    shows('open blender video', 'video.blender.org'),
    asked({ say: 'paste it in the search field', right: stays((n) => is(/Sharp Objects/.test(more<Note>(n).search), `the fields hold "${more<Note>(n).search}"`)) }),
    { say: 'open Notepad and paste it', settle: 5000, right: (n) => is(n.windows[0] === 'Notepad' && n.editor?.text.trim() === 'Sharp Objects', `the note says "${n.editor?.text ?? ''}"`) }] },
  siteroute: { what: 'A route on the map, and how to travel it', steps: [
    { say: 'show me the route from Lucknow to Delhi by train', settle: 14_000, right: (n) => is(/google\.[a-z.]+\/maps\/dir\/.*lucknow.*delhi/i.test(decodeURIComponent(n.url)) && /travelmode=transit|!3e3/.test(n.url), `on show is ${n.url}`) },
    { say: 'directions from Kanpur to Agra by car', settle: 14_000, right: (n) => is(/google\.[a-z.]+\/maps\/dir\/.*kanpur.*agra/i.test(decodeURIComponent(n.url)) && /travelmode=driving|!3e0/.test(n.url), `on show is ${n.url}`) }] },
  sitearticle: { what: 'A whole book on one page: words in it are found, and the next place', setup: named({ 'long book': 'gutenberg.org/files/1661/1661-h/1661-h.htm' }, `(()=>{const w=document.createTreeWalker(document.body,4);let seen=false,word=0;for(let n;n=w.nextNode();){let i=n.data.toLowerCase().indexOf('orange pips');if(i<0)continue;word++;const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+11);const b=r.getBoundingClientRect();if(b.top>=0&&b.bottom<=innerHeight)seen=true}return{word,seen,top:scrollY}})()`), steps: [
    shows('open my long book', 'gutenberg.org'),
    { say: 'find orange pips on this page', settle: 4000, right: stays((n) => is(more<Text>(n).seen, `the words are not in view, the page is at ${n.top}`)), honest: (a, n) => is(!/^\d+ of \d+/.test(a) || +a.split(' of ')[1]!.replace(/\D/g, '') >= more<Text>(n).word, `it says "${a}"`) },
    { say: 'next match', settle: 4000, right: stays((n, w) => is(more<Text>(n).seen && n.top !== w.top, `the page is at ${n.top}, it was at ${w.top}`)) }, { say: 'next match', settle: 4000, right: stays((n, w) => is(more<Text>(n).seen && n.top !== w.top, `the page is at ${n.top}, it was at ${w.top}`)) }] },
  sitetable: { what: 'A table of all countries: a line of it is read out', setup: named({ 'population table': 'worldometers.info/world-population/population-by-country' }, `{rows:[...document.querySelectorAll('table tr')].slice(0,4).map(r=>[...r.cells].map(c=>c.innerText.trim()))}`), steps: [
    shows('open my population table', 'worldometers.info'),
    { say: 'what does the table say about India', right: same, honest: (a, n) => { const r = more<{ rows: string[][] }>(n).rows.find((x) => x.includes('India')); return is(!!r && a.includes(r[2]!) && !/China/.test(a), `it says "${a}"`); } },
    { say: 'read the second row', right: same, honest: (a, n) => { const r = more<{ rows: string[][] }>(n).rows[2]!; return is(a.includes(r[1]!) && a.includes(r[2]!), `it says "${a}"`); } }] },
};
