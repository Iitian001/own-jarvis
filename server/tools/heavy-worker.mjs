// Runs in its own thread, because a hostile page, PDF or calendar can keep a parser busy for ever. The caller ends the thread.
import { parentPort } from 'node:worker_threads';
import { inflateRawSync } from 'node:zlib';

const jobs = {
  async page({ html, url }) {
    const { parseHTML } = await import('linkedom'); const { Defuddle } = await import('defuddle/node');
    let out = { title: '', text: '', author: '', published: '' };
    try { const d = await Defuddle(parseHTML(html).document, url, { markdown: true }); out = { title: d.title ?? '', text: d.content ?? '', author: d.author ?? '', published: d.published ?? '' }; } catch { /* plain way below */ }
    if (out.text.replace(/\s+/g, '').length < 200) {
      const doc = parseHTML(html).document; for (const n of doc.querySelectorAll('script,style,noscript,template,svg,head')) n.remove();
      const t = (doc.body?.textContent ?? doc.documentElement?.textContent ?? '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
      if (t.length > out.text.length) out.text = t;
      out.title ||= /<title[^>]*>([^<]{1,300})/i.exec(html)?.[1]?.trim() ?? '';
    }
    return out;
  },
  /** One value on a page, for watchers. */
  async pick({ html, selector }) { const { parseHTML } = await import('linkedom'); const n = parseHTML(html).document.querySelector(selector); return n ? n.textContent.replace(/\s+/g, ' ').trim() : null; },
  async pdf({ data, pages }) {
    const { extractText, getDocumentProxy } = await import('unpdf'); const doc = await getDocumentProxy(new Uint8Array(data)); const { totalPages, text } = await extractText(doc, { mergePages: false });
    return { pages: totalPages, text: text.slice(0, pages ?? 200).map((t, i) => `[page ${i + 1}]\n${t}`).join('\n\n') };
  },
  /** Word, Excel and PowerPoint files are zip files with XML inside. */
  office({ data }) {
    const b = Buffer.from(data), files = new Map(); let end = b.length - 22; while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--; if (end < 0) throw new Error('This is not a normal Office file.');
    for (let p = b.readUInt32LE(end + 16), n = b.readUInt16LE(end + 10); n > 0; n--) {
      if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('This Office file is damaged.');
      const how = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), at = b.readUInt32LE(p + 42); const name = b.toString('utf8', p + 46, p + 46 + nl);
      if (/^(word\/document|xl\/sharedStrings|xl\/worksheets\/sheet\d+|ppt\/slides\/slide\d+)\.xml$/.test(name)) { const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(s, s + size); files.set(name, (how === 0 ? raw : inflateRawSync(raw, { maxOutputLength: 40e6 })).toString('utf8')); }
      p += 46 + nl + el + cl;
    }
    const plain = (x) => x.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
    const num = (s) => +/\d+/.exec(s)[0], doc = files.get('word/document.xml'); if (doc) return { text: plain(doc.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*>/g, '\n').replace(/<\/w:tc>/g, '\t').replace(/<\/w:p>/g, '\n')) };
    const slides = [...files].filter(([n]) => n.startsWith('ppt/')).sort((a, z) => num(a[0]) - num(z[0])); if (slides.length) return { text: slides.map(([, x], i) => `[slide ${i + 1}]\n${plain(x.replace(/<\/a:p>/g, '\n'))}`).join('\n\n') };
    const shared = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1]));
    return { text: [...files].filter(([n]) => n.startsWith('xl/worksheets/')).sort((a, z) => num(a[0]) - num(z[0])).map(([, x], i) => `[sheet ${i + 1}]\n` + [...x.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].slice(0, 5000).map((r) => [...r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => { const v = /<v>([^<]*)<\/v>/.exec(c[2] ?? '')?.[1]; return /t="s"/.test(c[1]) ? shared[+v] ?? '' : v !== undefined ? plain(v) : plain(c[2] ?? ''); }).join('\t')).join('\n')).join('\n\n') };
  },
  /** Events between two times, repeats included. Times are real moments; all-day events carry the date. */
  async ics({ text, from, to, tz, max }) {
    const ICAL = (await import('ical.js')).default; const root = new ICAL.Component(ICAL.parse(text)), out = [];
    for (const z of root.getAllSubcomponents('vtimezone')) { const t = new ICAL.Timezone(z); if (t.tzid && !ICAL.TimezoneService.has(t.tzid)) ICAL.TimezoneService.register(t.tzid, t); }
    const offset = (ms, zone) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ms).map((x) => [x.type, x.value])); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms; };
    const wall = (t, zone) => { const g = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second); let ms = g - offset(g, zone); return g - offset(ms, zone); };
    const known = (z) => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } };
    // Real zones use Node's own table. A zone only described inside the file uses that description. No zone means the owner's.
    const at = (t, id) => { if (t.isDate) return wall(t, tz); if (t.zone === ICAL.Timezone.utcTimezone) return t.toUnixTime() * 1000; if (id && known(id)) return wall(t, id); if (t.zone && t.zone !== ICAL.Timezone.localTimezone) return t.toUnixTime() * 1000; return wall(t, tz); };
    const list = root.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c)), moved = new Map(); for (const e of list) if (e.isRecurrenceException()) { if (!moved.has(e.uid)) moved.set(e.uid, []); moved.get(e.uid).push(e); }
    const zoneOf = (e) => e.component.getFirstProperty('dtstart')?.getParameter('tzid');
    const add = (e, s, f) => { const id = zoneOf(e), a = at(s, id), b = f ? at(f, id) : a; if (e.component.getFirstPropertyValue('status') === 'CANCELLED') return; if (Math.max(b, a + 1) > from && a < to) out.push({ start: a, end: b, allDay: !!s.isDate, title: String(e.summary ?? '(no title)').slice(0, 300), where: String(e.location ?? '').slice(0, 300), notes: String(e.description ?? '').slice(0, 1000) }); };
    for (const e of list) {
      if (!e.startDate || e.isRecurrenceException()) continue;
      if (!e.isRecurring()) { add(e, e.startDate, e.endDate); continue; }
      for (const x of moved.get(e.uid) ?? []) e.relateException(x);
      const it = e.iterator(), id = zoneOf(e); for (let i = 0, n; i < 20000 && (n = it.next()); i++) { if (at(n, id) > to + 864e5) break; const d = e.getOccurrenceDetails(n); if (d.item !== e) { continue; } if (at(d.endDate, id) >= from - 864e5) add(e, d.startDate, d.endDate); }
    }
    for (const l of moved.values()) for (const e of l) add(e, e.startDate, e.endDate);
    return out.sort((a, b) => a.start - b.start).slice(0, max ?? 200);
  },
};
parentPort.on('message', async ({ id, job, args }) => { try { parentPort.postMessage({ id, ok: true, value: await jobs[job](args) }); } catch (e) { parentPort.postMessage({ id, ok: false, error: e instanceof Error ? e.message : String(e) }); } });
