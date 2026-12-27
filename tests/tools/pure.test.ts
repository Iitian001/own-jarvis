import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { calculate } from '../../server/tools/calc.ts';
import { Heavy } from '../../server/tools/heavy.ts';
import { cityZone, parseFeed } from '../../server/tools/info.ts';
import { pickApp } from '../../server/tools/laptop.ts';
import { checkUrl, isPublic } from '../../server/tools/net.ts';
import { parseDuck, parseExa } from '../../server/tools/web.ts';
import { dayStart } from '../../server/tools/calendar.ts';
import { readCondition } from '../../server/schedule/watch.ts';
import { parseWhen, sayWhen } from '../../server/schedule/when.ts';

const sig = new AbortController().signal;
test('private and tricky addresses are refused', () => {
  for (const a of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', 'fd00::1', 'fe80::1', '224.0.0.1', '2002:7f00:1::', 'x']) assert.equal(isPublic(a), false, a);
  for (const a of ['1.1.1.1', '104.20.23.154', '2606:4700::1111', '64:ff9b::101:101']) assert.equal(isPublic(a), true, a);
  for (const u of ['http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'file:///etc/passwd', 'http://user:pw@example.com/', 'http://example.com:22/', 'javascript:alert(1)', 'nope']) assert.throws(() => checkUrl(u), Error, u);
  assert.throws(() => checkUrl('http://192.168.0.1/x', new URL('https://example.com')));
});
test('calculator', () => {
  for (const [q, a] of [['2+3*4', '14'], ['20% of 80', '16'], ['200+10%', '220'], ['(1,250 + 50) / 2', '650'], ['2^3^2', '512'], ['-3^2', '-9'], ['sqrt(16) + max(1, 2, 3)', '7'], ['0.1+0.2', '0.3'], ['5!', '120'], ['3 x 4', '12'], ['round(2.345, 2)', '2.35']] as const) assert.equal(calculate(q), a, q);
  for (const q of ['process.exit()', '1/0', 'constructor(1)', '2+', '']) assert.throws(() => calculate(q), Error, q);
});
test('times in plain words', () => {
  const tz = 'Europe/London', now = Date.parse('2026-12-24T10:30:00Z'), at = (s: string, n = now) => { const p = parseWhen(s, tz, n); return p.ok ? new Date(p.nextAt).toISOString().slice(0, 16) : p.why; };
  for (const [q, a] of [['in 20 minutes', '2026-12-24T10:50'], ['in 1 hour and 30 minutes', '2026-12-24T12:00'], ['in half an hour', '2026-12-24T11:00'], ['tomorrow at 9', '2026-12-25T09:00'], ['tomorrow', '2026-12-25T09:00'], ['at 5', '2026-12-24T17:00'], ['at 9', '2026-12-24T21:00'], ['at 9am', '2026-12-25T09:00'], ['tonight', '2026-12-24T20:00'], ['tomorrow morning', '2026-12-25T08:00'], ['monday 3pm', '2026-12-28T15:00'], ['on 5 january at 17:30', '2027-01-05T17:30'], ['2027-01-05T09:00', '2027-01-05T09:00'], ['in 3 days', '2026-12-27T10:30'], ['next friday at 8pm', '2027-01-01T20:00'], ['17:45', '2026-12-24T17:45'], ['today at 6', '2026-12-24T18:00']] as const) assert.equal(at(q), a, q);
  for (const [q, a] of [['every day at 8', 'every day at 08:00'], ['every weekday at 8:30', 'every weekday at 08:30'], ['every monday and thursday at 7pm', 'every Monday and Thursday at 19:00'], ['every 2 hours', 'every 2 hours'], ['every morning', 'every day at 08:00'], ['weekends at 10', 'every weekend day at 10:00'], ['every month on the 1st at 9', 'every month on day 1 at 09:00'], ['every year on 5 may', 'every year on 5 May at 09:00'], ['daily 7:15', 'every day at 07:15']] as const) { const p = parseWhen(q, tz, now); assert.equal(p.ok ? sayWhen(p.when, tz, now) : p.why, a, q); }
  assert.equal(parseWhen('blah', tz, now).ok, false); assert.equal(parseWhen('2020-01-01T09:00', tz, now).ok, false);
  assert.equal(at('tomorrow at 9', Date.parse('2027-03-27T12:00:00Z')), '2027-03-28T08:00'); // the clocks change that night
  assert.equal(new Date(dayStart('America/New_York', 0, now)).toISOString(), '2026-12-24T05:00:00.000Z');
});
test('conditions, feeds and search pages', () => {
  assert.deepEqual(readCondition('below 1,200.50 EUR'), { type: 'below', n: 1200.5 }); assert.deepEqual(readCondition('contains In Stock'), { type: 'has', what: 'in stock' }); assert.throws(() => readCondition('when it feels right'));
  const f = parseFeed('<rss><channel><item><title>A &amp; B - BBC</title><link>https://x.com/1</link><source url="u">BBC</source><pubDate>Thu, 24 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>'); assert.deepEqual(f, [{ title: 'A & B', url: 'https://x.com/1', source: 'BBC', when: '2026-12-24T08:00:00.000Z' }]);
  assert.equal(parseFeed('<feed><entry><title>T</title><link rel="self" href="https://x.com/s"/><link rel="alternate" href="https://x.com/a"/></entry></feed>')[0]!.url, 'https://x.com/a');
  assert.deepEqual(parseDuck(`<a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fnodejs.org%2F&rut=1" class='result-link'>Node <b>js</b></a></td><tr><td class='result-snippet'>Runs &amp; runs</td>`), [{ title: 'Node js', url: 'https://nodejs.org/', text: 'Runs & runs' }]);
  assert.equal(parseExa('Title: One\nURL: https://a.com\nPublished: 2026-01-02T00:00\nText: hello there\n\n---\n\nTitle: Two\nURL: https://b.com\nPublished: N/A\nHighlights:\nyes').map((x) => `${x.title}|${x.url}|${x.date}|${x.text}`).join(), 'One|https://a.com|2026-01-02|hello there,Two|https://b.com|undefined|yes');
});
test('app names', () => { const a = ['Word', 'WordPad', 'Google Chrome', 'Microsoft Edge', 'Visual Studio Code', 'File Explorer', 'Uninstall Spotify', 'Spotify', 'Calculator', 'Paint', 'Character Map'].map((name) => ({ name, id: name })); for (const [q, r] of [['word', 'Word'], ['chrome', 'Google Chrome'], ['vscode', 'Visual Studio Code'], ['spotify', 'Spotify'], ['files', 'File Explorer'], ['edge', 'Microsoft Edge'], ['ms paint', 'Paint'], ['charmap', 'Character Map'], ['zzz', undefined]] as const) assert.equal(pickApp(q, a).app?.name, r, q); });

const zip = (files: Record<string, string>) => { const parts: Buffer[] = [], dir: Buffer[] = []; let at = 0; for (const [n, t] of Object.entries(files)) { const name = Buffer.from(n), d = deflateRawSync(Buffer.from(t)), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(8, 8); h.writeUInt16LE(name.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42); parts.push(h, name, d); dir.push(c, name); at += 30 + name.length + d.length; } const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, ...dir, e]); };
test('the reading thread: pages, Office files, and it can be killed', async () => {
  const h = new Heavy(); try {
    const p = await h.run('page', { html: `<html><head><title>Hello</title><script>evil()</script></head><body><article><h1>Hello</h1><p>${'Good words here. '.repeat(30)}</p></article></body></html>`, url: 'https://x.com' }, sig); assert.match(p.text, /Good words/); assert.doesNotMatch(p.text, /evil/);
    await assert.rejects(h.run('page', { html: '<p>' + '<div>'.repeat(200_000), url: 'https://x.com' }, sig, 5), /too long/);
    assert.equal(await h.run('pick', { html: '<b class="p"> 12 <i>EUR</i></b>', selector: '.p' }, sig), '12 EUR');
    assert.equal((await h.run('office', { data: zip({ 'word/document.xml': '<w:p><w:t>Dear &amp; all</w:t></w:p><w:p><w:t>Bye</w:t></w:p>' }) }, sig)).text, 'Dear & all\nBye\n');
    assert.match((await h.run('office', { data: zip({ 'xl/sharedStrings.xml': '<sst><si><t>Name</t></si></sst>', 'xl/worksheets/sheet1.xml': '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row>' }) }, sig)).text, /Name\t42/);
  } finally { await h.close(); }
});
test('calendar: repeats, moved and cancelled dates, time zones, all day', async () => {
  const h = new Heavy(); try {
    const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Standup', 'DTSTART;TZID=America/New_York:20270301T090000', 'DTEND;TZID=America/New_York:20270301T091500', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE;TZID=America/New_York:20270322T090000', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:a', 'RECURRENCE-ID;TZID=America/New_York:20270315T090000', 'SUMMARY:Standup late', 'DTSTART;TZID=America/New_York:20270315T110000', 'DTEND;TZID=America/New_York:20270315T111500', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20270316', 'DTEND;VALUE=DATE:20270317', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:c', 'SUMMARY:Gone', 'STATUS:CANCELLED', 'DTSTART:20270316T100000Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const e = await h.run('ics', { text, from: Date.parse('2027-03-07T00:00Z'), to: Date.parse('2027-03-31T00:00Z'), tz: 'Europe/London' }, sig);
    assert.deepEqual(e.map((x) => `${new Date(x.start).toISOString().slice(0, 16)} ${x.title}`), ['2027-03-08T14:00 Standup', '2027-03-15T15:00 Standup late', '2027-03-16T00:00 Holiday', '2027-03-29T13:00 Standup']); assert.equal(e[2]!.allDay, true);
  } finally { await h.close(); }
});

test('the zone of a big city comes from the machine, a place with a hint or an unknown one from the web', () => {
  assert.equal(cityZone('Tokyo'), 'Asia/Tokyo'); assert.equal(cityZone(' new york '), 'America/New_York'); assert.equal(cityZone('London'), 'Europe/London'); assert.equal(cityZone('Kolkata'), cityZone('kolkata')); assert.ok(cityZone('Kolkata'));
  for (const s of ['Paris, Texas', 'Pune', 'Troll', 'San Juan', 'GMT', '']) assert.equal(cityZone(s), undefined, s);
});
