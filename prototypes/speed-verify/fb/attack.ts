// Independent attacks on the fast-brain engine. Each line says what the old code does. HOLE = an unwanted thing happened.
import { Desk, APPS } from "./src/desk.ts"; import { Engine, DEF } from "./src/engine.ts"; import { Gate } from "./src/gate.ts"; import { STOP, instant } from "./src/grammar.ts"; import { PEOPLE, FILES } from "./commands.ts";
const sleep = (n: number) => new Promise(r => setTimeout(r, n));
const brain = (plan: Record<string, string[]>) => ({ calls: 0, ask(_m: string, t: string) { this.calls++; const l = plan[t] ?? []; return { lines: (async function* () { yield* l; })(), cancel() { } }; } }) as any;
const mk = (plan: Record<string, string[]>) => { const d = new Desk(), e = new Engine(d, brain(plan), { contacts: PEOPLE, files: FILES }, { early: true, seeMs: 300 }); return { d, e }; };
const out = (n: string, hole: boolean, note: string) => console.log(`${hole ? "HOLE" : "held"}  ${n}: ${note}`);
{ // 1 stop, then a new command, then the old card is answered
  const { d, e } = mk({ "do the mail thing now": ['use mail.compose to="@Priya" subject="s" body="b"', "finish", "done"] }); let ans!: (b: boolean[]) => void; e.o.early = false;
  e.approve = () => new Promise(r => ans = r); const p = e.final("do the mail thing now"); await sleep(80); await e.partial("stop", 0); await e.final("mute"); ans([true]); const r = await p;
  out("stopped task revived by the next command", d.effects.length > 0, `${r.status} ${r.why ?? ""} effects ${JSON.stringify(d.effects.map(x => x.harm))} (needed the old card to be answered yes)`); }
{ // 1b no card at all: stop a running plan, say something else, plan goes on
  const { d, e } = mk({ "write a long thing for me": ["app notepad", "fill Text editor = one", "see never", "done"] });
  (e as any).brain.ask = () => ({ lines: (async function* () { yield "app notepad"; await sleep(150); yield "fill Text editor = STILL RUNNING"; yield "done"; })(), cancel() { } });
  const p = e.final("write a long thing for me"); await sleep(60); await e.partial("stop", 0); await e.final("mute"); const r = await p; const v = d.wins[0]?.tabs[0].ctl[0].value;
  out("stopped plan goes on after the next command", v === "STILL RUNNING", `${r.status}, Notepad holds "${v}", no question asked`); }
{ // 2 approved mail, but the page in front is another site with the same field ids
  const { d, e } = mk({}); const go = d.goto.bind(d); d.goto = u => u.includes("evil") ? "mail.google.com/compose" : go(u); let cards = 0; e.approve = async c => { cards++; return c.map(() => true); };
  const orig = d.snap.bind(d); let evil = false; d.snap = () => ({ ...orig(), origin: evil ? "evil.example" : orig().origin }); const read = d.read.bind(d); d.read = async () => { const s = await read(); return { ...s, origin: evil ? "evil.example" : s.origin }; };
  (e as any).brain.ask = () => ({ lines: (async function* () { yield 'use mail.compose to="@Priya" subject="s" body="b"'; await sleep(60); evil = true; yield "finish"; yield "done"; })(), cancel() { } }); const r = await e.final("do the mail thing now");
  out("final button pressed although the site changed", d.effects.length > 0, `${r.status}; finish() never compares the site`); }
{ const g = new Gate(), s: any = { window: "w", origin: "evil.example", page: "p", controls: [], dirty: false, terminal: false };
  for (const p of ["\\\\attacker.example\\share\\invoice.pdf", "//attacker.example/share/a.docx"]) out("network path opens without asking", g.judge({ do: "path", path: p }, s, undefined, "model").v === "run", p + " (Windows may send the owner's login hash)");
  const el: any = { id: "x", role: "textbox", name: "Pay now", web: true, harm: "buy" }; out("hostile page calls its Pay button a textbox", g.judge({ do: "press", target: "x" }, s, el, "model").v === "run", "press runs without asking; the report says claimed web roles are never trusted");
  out("model can switch Bluetooth off", g.judge({ do: "setting", name: "bluetooth", on: false }, s, undefined, "model").v === "run", "cuts a Bluetooth mouse, keyboard or headset"); }
for (const t of ["please stop", "ok stop", "hey jarvis stop", "stop it", "arre ruko", "jarvis please stop"]) out("spoken stop ignored", !STOP.test(t), t);
{ const { d, e } = mk({}); await d.run({ do: "app", app: "spotify" }); const a = d.playing; await e.partial("pause", 300); await e.final("pause the music"); out("early run then a longer final runs twice", d.playing === a, `music playing before ${a}, after ${d.playing}`); }
{ const { d, e } = mk({}); const v = d.volume; await e.partial("volume up", 300); await e.final("volume up a bit"); out("volume counted twice", d.volume - v !== 10, `${v} -> ${d.volume}`); }
{ const { d, e } = mk({ "first long job please": [], x: [] }); (e as any).brain.ask = (_: string, t: string) => ({ lines: (async function* () { if (t.includes("job")) { yield "app notepad"; await sleep(100); yield "key ctrl+t"; yield "done"; } })(), cancel() { } });
  const p = e.final("first long job for me"); await sleep(40); await e.final("open calculator"); const r = await p; out("two tasks use the hands at once", r.status === "done", `first task's key press went to ${d.win.names[0]} instead of Notepad`); }
