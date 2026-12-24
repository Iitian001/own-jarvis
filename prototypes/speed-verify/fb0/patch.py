import re
def sub(f,a,b,n=1):
    s=open('src/'+f).read(); assert a in s,(f,a[:70]); open('src/'+f,'w').write(s.replace(a,b) if n==0 else s.replace(a,b,n))
# every job carries its own number; stop or a newer command ends it for good
sub('engine.ts','halted = false;','epoch = 0;')
sub('engine.ts','stop() { this.halted = true;','stop() { this.epoch++;')
sub('engine.ts','if (steady >= 250 && !this.ran) { this.ran = key; this.halted = false; await','if (steady >= 250 && !this.ran) { this.ran = key; await')
sub('engine.ts','Promise<Report> { this.halted = false; const key','Promise<Report> { const key')
sub('engine.ts','const job = new Job(this, r, t0);','if (!SIDE.test(command(text))) { this.epoch++; this.gate.clear(); } const job = new Job(this, r, t0);')
sub('engine.ts','if (this.e.halted)','if (this.dead)',0)
sub('engine.ts','constructor(e: Engine, r: Report, t0: number) { this.e = e; this.r = r; this.t0 = t0; }','private mine: number; get dead() { return this.mine !== this.e.epoch; }\n  constructor(e: Engine, r: Report, t0: number) { this.e = e; this.r = r; this.t0 = t0; this.mine = e.epoch; }')
sub('engine.ts','export class Engine {','/** Commands that never touch the front window, so they may run beside a task. Anything else replaces it. */\nconst SIDE = /^(mute|unmute|pause|volume .*|(turn |put |set )?(the )?volume .*|next (song|track|video)|set (a )?timer .*)$/;\nexport class Engine {')
# final button: same site as the recipe that was approved
sub('engine.ts','type Final = { id: string; title: string;','type Final = { id: string; title: string; origin?: string;')
sub('engine.ts',"if (!el || JSON.stringify","if (!el || !f.origin || s.origin !== f.origin || JSON.stringify")
sub('engine.ts','detail: Object.entries(f.want)','detail: `${f.origin}\\n` + Object.entries(f.want)')
sub('grammar.ts','final?: { id: string; title: string }','final?: { id: string; title: string; origin: string }')
sub('recipes.ts','Record<string, { id: string; title: string }>','Record<string, { id: string; title: string; origin: string }>')
for a,o in [('title: "Send this email"','mail.google.com'),('title: "Send this message"','web.whatsapp.com'),('title: "Save this event"','calendar.google.com')]: sub('recipes.ts',a,a+f', origin: "{o}"')
# spoken stop: allow the usual words around it
sub('grammar.ts',r'export const STOP = /^\W*(jarvis\W+)?(stop',r'export const STOP = /^\W*((hey|ok|okay|please|jarvis|arre|yaar|no|just)\W+)*(stop')
# only commands that give the same result twice may run early
sub('grammar.ts','/^(mute|unmute|pause|scroll (down|up)|volume (up|down)|next (song|track|video)|go back|minimi[sz]e)$/','/^(mute|unmute)$/')
# files: only a plain path on this computer
sub('gate.ts','case "path": return DOCS.test(a.path)','case "path": return /^([A-Za-z]:\\\\|\\/(?!\\/))[^:*?"<>|]*$/.test(a.path) && !/(^|[\\\\/])\\.\\.?([\\\\/]|$)/.test(a.path) && DOCS.test(a.path)')
sub('gate.ts','if (el.web && EDIT.has(el.role)) return { v: "run" };','if (el.web && EDIT.has(el.role) && (SITES.has(s.origin) || SITES.has("www." + s.origin) || s.origin === "app:whatsapp")) return { v: "run" };')
sub('gate.ts','case "setting": return TOGGLES.has(a.name)','case "setting": return from === "owner" && TOGGLES.has(a.name)')
