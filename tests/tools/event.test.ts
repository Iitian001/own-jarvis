import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { autoAnswer, tempDir, testApp } from '../helpers.ts';
const home = fs.realpathSync(tempDir()); process.env.HOME = home; process.env.USERPROFILE = home; // before anything asks for the home folder
const { default: tools } = await import('../../server/tools/module.ts'), { icsOf } = await import('../../server/tools/event.ts'), { Heavy } = await import('../../server/tools/heavy.ts'), { laptop } = await import('../../server/tools/os/os.ts');
const sig = new AbortController().signal, read = async (text: string) => { const h = new Heavy(); try { return await h.run('ics', { text, from: 0, to: Date.parse('2100-01-01'), tz: 'Europe/London' }, sig); } finally { await h.close(); } };

test('the calendar file: read back the same, odd characters stay text, lines are short', async () => {
  const start = Date.parse('2027-07-05T14:00:00Z'), e = { title: 'Lunch; with Ana, 50% \\o/ 你好 '.repeat(6).trim(), start, end: start + 5400e3, allDay: false, where: 'Café 9\r\nATTENDEE:mailto:evil@x.com', notes: 'one\ntwo\r\nEND:VEVENT\nBEGIN:VEVENT', remind: 30, tz: 'Europe/London' }, t = icsOf(e, 'a', 0);
  for (const l of t.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l); assert.ok(!/(^|[^\r])\n/.test(t)); assert.doesNotMatch(t, /^ATTENDEE/m); assert.equal(t.match(/^BEGIN:VEVENT/gm)!.length, 1); assert.match(t, /TRIGGER:-PT30M/);
  const [r, ...more] = await read(t); assert.equal(more.length, 0); assert.equal(r!.title, e.title.slice(0, 300)); assert.equal(r!.start, start); assert.equal(r!.end, e.end); assert.equal(r!.where, 'Café 9\nATTENDEE:mailto:evil@x.com'); assert.equal(r!.notes, 'one\ntwo\nEND:VEVENT\nBEGIN:VEVENT');
  const d = icsOf({ title: 'Trip', start: Date.parse('2027-03-27T00:00Z'), end: Date.parse('2027-03-28T23:00Z'), allDay: true, remind: null, tz: 'Europe/London' }); assert.match(d, /DTSTART;VALUE=DATE:20270327\r\nDTEND;VALUE=DATE:20270329/); assert.doesNotMatch(d, /VALARM/); // over a clock change
});
test('adding an event always asks first and shows everything; a no leaves nothing behind', async () => {
  const opened: string[] = [], l = laptop(); l.folders = async () => ({ documents: path.join(home, 'Documents') }); l.can = () => true; l.open = async (f) => { opened.push(f); }; // stands in for the calendar program: no window opens on the owner's screen
  const app = await testApp([tools]); try {
    app.core.settings.ownerPatch({ owner: { timezone: 'Europe/London' } }); app.core.safety.setMode('auto', 60); const run = app.ctx.runs.create({ origin: 'owner' }), dir = path.join(home, 'Documents', 'Jarvis', 'Events'); let n = 0;
    const go = async (input: unknown) => { const r = await run.exec({ callId: `e${++n}`, name: 'create_event', input }); return { ...r, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('') }; }; const y = new Date().getUTCFullYear() + 1, input = { title: 'Dentist', when: `${y}-07-05T15:00`, minutes: 45, where: 'High Street 4', reminder_minutes: 60 };
    const no = autoAnswer(app, false); assert.equal((await go(input)).refused, 'owner'); assert.equal(no.length, 1, 'auto mode asks too'); assert.ok(!fs.existsSync(dir)); assert.match(no[0]!.preview, new RegExp(`^Title: Dentist\nWhen: \\w+,? 5 July ${y}, 15:00 to 15:45 \\(Europe/London time\\)\nPlace: High Street 4\nReminder: 1 hour before\n`)); no.off();
    const yes = autoAnswer(app, true), r = await go(input); assert.equal(r.ok, true, r.text); assert.match(r.text, /not saved until the owner presses Save/); const f = path.join(dir, fs.readdirSync(dir)[0]!); assert.equal(path.basename(f), `${y}-07-05 1500 Dentist.ics`); const [e] = await read(fs.readFileSync(f, 'utf8')); assert.equal(new Date(e!.start).toISOString(), `${y}-07-05T14:00:00.000Z`);
    assert.deepEqual(opened, [f]); l.can = () => 'there is no desktop here'; assert.match((await go(input)).text, /^Not in the calendar yet.*no desktop/); l.can = () => true;
    assert.equal((await go(input)).ok, true); assert.equal(fs.readdirSync(dir).length, 3, 'never overwrites'); assert.equal((await go({ title: '../../x:y', when: 'tomorrow', all_day: true, days: 2 })).ok, true); assert.equal(fs.readdirSync(dir).length, 4); assert.match(yes.at(-1)!.preview, / to .*, all day/);
    for (const bad of [{ title: 'x', when: 'every day at 9' }, { title: 'x', when: '2020-01-01T09:00' }, { title: 'x', when: `${y}-02-31` }, { title: 'x', when: 'blah' }]) { const asked = yes.length; assert.equal((await go(bad)).ok, false, bad.when); assert.equal(yes.length, asked); }
    // Said as "in 5 minutes", answered a little later: still the time that was shown.
    yes.off(); let shown = ''; const off = app.core.bus.on('approval.request', (x) => { shown = x.approval.preview; setTimeout(() => app.core.gate.answer(x.approval.id, x.approval.digest, true, 'click', false), 1200); }); const s = await go({ title: 'Soon', when: 'in 5 minutes' }); off(); assert.equal(s.ok, true, s.text); const soon = fs.readdirSync(dir).find((x) => x.includes('Soon'))!; assert.ok(shown.includes(`, ${soon.slice(11, 13)}:${soon.slice(13, 15)} to `), shown);
  } finally { await app.close(); }
});
