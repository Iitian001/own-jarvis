/** The instant lane: whole-sentence rules, no model. A rule must explain EVERY word, otherwise the sentence goes to the model.
 *  English plus common Hinglish word order ("YouTube kholo", "volume kam karo"). */
import { APPS } from "./desk.ts";
import { clean, command, pick, type Named } from "./text.ts";
import { FINAL, RECIPES, type Args } from "./recipes.ts";
import type { Act, Ctl, Snap } from "./types.ts";
export type Contact = Named & { phone?: string; email?: string };
export type Ctx = { snap: Snap; open: { app: string; names: string[] }[]; contacts: Contact[]; files: (Named & { path: string })[]; now?: Date };
export type Hit = { kind: "do"; lane: "instant" | "recipe"; acts: Act[]; final?: { id: string; title: string }; tag: string } | { kind: "which"; choices: string[] } | { kind: "stop" } | null;
const PLACES: (Named & { r: string; a?: Args })[] = [
  { names: ["gmail", "my mail", "my email", "mail", "email", "inbox"], r: "mail.open" }, { names: ["whatsapp web"], r: "whatsapp.open" }, { names: ["youtube", "you tube"], r: "youtube.home" }, { names: ["a new document", "new document", "a new google doc", "new google doc"], r: "docs.new" },
  ...Object.entries({ bluetooth: ["bluetooth settings"], "network-wifi": ["wifi settings", "wi-fi settings"], display: ["display settings", "brightness settings"], sound: ["sound settings"], windowsupdate: ["windows update", "windows updates", "for windows updates", "for updates", "update settings"], printers: ["printer settings", "printers"], batterysaver: ["battery settings"], appsfeatures: ["installed apps", "apps settings"] }).map(([page, names]) => ({ names, r: "settings.page", a: { page } })),
];
RECIPES["youtube.home"] = () => [{ do: "url", url: "https://www.youtube.com/" }];
const FOLDERS: Named[] = [{ names: ["downloads", "downloads folder", "my downloads"] }, { names: ["documents", "documents folder", "my documents"] }, { names: ["desktop folder"] }, { names: ["pictures", "photos folder", "pictures folder"] }];
export const STOP = /^\W*(jarvis\W+)?(stop|halt|freeze|abort|cancel|wait|hold on|ruko|ruk jao|bas|no no)\b/i;
/** Commands that nothing can sensibly follow and that are harmless to repeat; these may run on a steady partial transcript. */
export const CLOSED = /^(mute|unmute|pause|scroll (down|up)|volume (up|down)|next (song|track|video)|go back|minimi[sz]e)$/;
const one = (acts: Act[], tag: string, lane: "instant" | "recipe" = "instant"): Hit => ({ kind: "do", lane, acts, tag });
const rec = (r: string, a: Args, tag = r): Hit => ({ kind: "do", lane: "recipe", acts: RECIPES[r](a), final: FINAL[r], tag });
const NUM: Record<string, number> = { zero: 0, ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, "one hundred": 100, full: 100, half: 50, max: 100, maximum: 100, five: 5, fifteen: 15, two: 2, three: 3, one: 1 };
const num = (s: string) => /^\d+$/.test(s) ? +s : NUM[s];
/** Words that mean the sentence is longer than one literal command. Content slots containing them go to the model. */
const JOIN = /\b(and then|then|and (send|open|delete|play|close|buy|pay|reply|search|click|email|message|tell)|after that|unless|except|if|aur)\b/;
const ASK_BRAIN = /^(how|why|what|when|where|who|which|should|is|are|do not|dont|never|did|does|was|kaise|kyu|kya|mat)\b|\b(dont|do not|never|mat)\b/;
function opening(what: string, x: Ctx): Hit {
  what = what.replace(/^(the|my|a|an) (?!document|new)/, "");
  const apps = APPS.map(a => ({ names: a.names, act: { do: "app", app: a.id } as Act }));
  const places = PLACES.map(p => ({ names: p.names, hit: rec(p.r, p.a ?? {}) }));
  const files = x.files.map(f => ({ names: f.names, act: { do: "path", path: f.path } as Act }));
  const dirs = FOLDERS.map(f => ({ names: f.names, act: { do: "url", url: "", } as Act, dir: f.names[0] }));
  const m0 = pick(what, [...apps, ...places, ...files, ...dirs] as (Named & { act?: Act; hit?: Hit; dir?: string })[]);
  const short = what.replace(/ (app|application|website|site|window)$/, ""); if (m0.kind === "none" && short !== what) return opening(short, x); const m = m0;
  if (m.kind === "many") return { kind: "which", choices: m.items.map(i => i.names[0]) };
  if (m.kind === "none") return null;
  if (m.item.dir) return one([{ do: "app", app: "explorer" }, { do: "press", target: "Downloads", role: "treeitem" }], "folder");
  return m.item.hit ?? one([m.item.act!], "open");
}
export function control(name: string, s: Snap): { kind: "one"; el: Ctl } | { kind: "many"; items: Ctl[] } | { kind: "none" } {
  const m = pick(name.replace(/^the /, "").replace(/ (button|link|tab|icon|menu|option)$/, ""), s.controls.filter(c => c.role !== "text").map(c => ({ names: [c.name], c })));
  return m.kind === "one" ? { kind: "one", el: m.item.c } : m.kind === "many" ? { kind: "many", items: m.items.map(i => i.c) } : { kind: "none" };
}
/** People by full name, nickname or first name. A first name shared by two people is never guessed. */
export const person = (n: string, list: Contact[]) => pick(n.replace(/^(my|to) /, ""), list.map(c => ({ names: [...new Set(c.names.flatMap(x => [x, x.split(" ")[0]]))], c })), 0.8);
const who = (n: string, x: Ctx) => { const p = person(n, x.contacts); return p.kind === "one" ? { ...p, item: p.item.c } : p.kind === "many" ? { kind: "many" as const, items: p.items.map(i => i.c) } : p; };
function single(t: string, raw: string, x: Ctx): Hit {
  let m: RegExpMatchArray | null;
  const R = (re: RegExp) => (m = t.match(re));
  if (R(/^(?:turn |put |set )?(?:the )?volume (?:to |at )?(\w+(?: hundred)?)(?: percent| %|%)?$/) && num(m![1]) !== undefined) return one([{ do: "volume", to: num(m![1]) }], "volume");
  if (R(/^(?:turn )?(?:the )?(?:volume|sound|awaaz|awaz) (?:thoda |thodi )?(up|down|kam|badhao|badha do|kam karo|kam kar do)(?: karo| a (?:bit|little))?$/) || R(/^(increase|raise|lower|decrease|reduce) (?:the )?(?:volume|sound)$/) || R(/^turn (up|down) (?:the )?(?:volume|sound)$/) || R(/^(?:turn|make) it (up|down|louder|quieter|softer)(?: a (?:bit|little))?$/) || R(/^(louder|quieter|softer)$/)) return one([{ do: "volume", by: /up|badha|incr|raise|loud/.test(m![1]) ? 10 : -10 }], "volume");
  if (R(/^(mute|unmute)(?: (?:the )?(?:sound|volume|laptop|audio))?$/)) return one([{ do: "volume", mute: m![1] === "mute" }], "volume");
  if (R(/^(pause|resume|play)(?: (?:the )?(?:music|song|video|it|gaana|gana))?$/) || R(/^(gaana|gana|music) (?:band|roko|pause) ?(?:karo|kar do)?$/)) return one([{ do: "media", what: "playpause" }], "media");
  if (R(/^(?:play (?:the )?)?(next|previous|skip|agla)(?: (?:this )?(?:song|track|video|gaana))?$/)) return one([{ do: "media", what: m![1] === "previous" ? "prev" : "next" }], "media");
  if (R(/^(?:scroll|page) (down|up)(?: (?:a )?(?:bit|little|more))?$/) || R(/^(neeche|niche|upar) (?:jao|karo|scroll karo)$/)) return one([{ do: "scroll", by: /up/.test(m![1]) ? -600 : 600 }], "scroll");
  if (R(/^(?:scroll|go) all the way (up|down)$/)) return one([{ do: "key", combo: m![1] === "up" ? "home" : "end" }], "scroll");
  if (R(/^(?:scroll|go) to (?:the )?(top|bottom)$/)) return one([{ do: "key", combo: m![1] === "top" ? "home" : "end" }], "scroll");
  if (R(/^(?:open )?(?:a |another )?(?:new )?tab$/)) return one([{ do: "key", combo: "ctrl+t" }], "tab");
  if (R(/^(?:go )?(back|forward)$/) || R(/^(refresh|reload)(?: (?:the |this )?page)?$/)) return one([{ do: "key", combo: { back: "alt+left", forward: "alt+right" }[m![1]] ?? "f5" }], "tab");
  if (R(/^(?:take (?:a )?)?screenshot$/)) return one([{ do: "key", combo: "win+shift+s" }], "shot");
  if (R(/^(minimi[sz]e|maximi[sz]e)(?: (?:this|the window|window|it))?$/)) return one([{ do: "window", what: m![1].startsWith("min") ? "min" : "max" }], "window");
  if (R(/^(?:show|go to) (?:the |me the )?desktop$/)) return one([{ do: "window", what: "desktop" }], "window");
  if (R(/^(?:turn|switch) (on|off) (?:the )?(bluetooth|night light|dark mode)$/) || R(/^(?:the )?(bluetooth|night light|dark mode) (on|off)(?: karo| kar do)?$/)) { const [a, b] = [m![1], m![2]], on = a === "on" || b === "on"; return one([{ do: "setting", name: /^(on|off)$/.test(a) ? b : a, on }], "setting"); }
  if (R(/^set (?:a )?timer (?:for )?(\w+) minutes?$/) && num(m![1])) return one([{ do: "timer", minutes: num(m![1]) }], "timer");
  if (R(/^close (?:this |the |current )?(tab|window|this|it)$/)) return one([{ do: "close", what: m![1] === "tab" ? "tab" : "window" }], "close");
  if (R(/^close (.+)$/) || R(/^(.+?) band (?:karo|kar do)$/)) { const p = pick(m![1].replace(/^the /, ""), x.open.map(o => o)); if (p.kind === "many") return { kind: "which", choices: p.items.map(i => i.names[0]) }; return p.kind === "one" && p.score >= 0.85 ? one([{ do: "window", what: "focus", target: p.item.app }, { do: "close", what: "window", target: p.item.app }], "close") : null; }
  if (R(/^(?:switch|change|go) to (.+)$/)) { const p = pick(m![1], x.open); if (p.kind === "one") return one([{ do: "window", what: "focus", target: p.item.app }], "switch"); return opening(m![1], x); }
  if (R(/^(?:message|whatsapp|text) (.+?) (?:on whatsapp )?(?:saying|that|ki|:) (.+)$/) || R(/^send (?:a )?(?:whatsapp )?message to (.+?) (?:on whatsapp )?(?:saying|that) (.+)$/) || R(/^send (.+?) an? (?:whatsapp|message)(?: message)? (?:saying|that) (.+)$/) || R(/^(.+?) ko (?:whatsapp|message) (?:karo|bhejo) ki (.+)$/)) {
    const said = m![2]; if (JOIN.test(said)) return null; const p = who(m![1], x); if (p.kind === "many") return { kind: "which", choices: p.items.map(i => i.names[0]) }; if (p.kind !== "one" || !p.item.phone) return null;
    const i = raw.toLowerCase().lastIndexOf(said.split(" ")[0] + " " + (said.split(" ")[1] ?? "")); return rec("whatsapp.write", { phone: p.item.phone, text: (i >= 0 ? raw.slice(i) : said).trim() }); }
  if (R(/^(?:send an? )?(?:email|mail) (?:to )?(.+?) (?:with )?subject (.+?) (?:saying|body|message) (.+)$/)) { if (JOIN.test(m![3])) return null; const p = who(m![1], x); if (p.kind === "many") return { kind: "which", choices: p.items.map(i => i.names[0]) }; if (p.kind !== "one" || !p.item.email) return null; return rec("mail.compose", { to: p.item.email, subject: m![2], body: m![3] }); }
  if (R(/^(?:play|chalao) (.+?)(?: on youtube)$/) || R(/^youtube (?:pe|par) (.+?) (?:chalao|play karo|lagao)$/)) return JOIN.test(m![1]) ? null : rec("youtube.play", { q: m![1] });
  if (R(/^(?:search|find|look)(?: for)? (.+?) (?:on|in) (youtube|amazon|google|gmail|my mail)$/) || R(/^search (youtube|amazon|google|gmail) for (.+)$/) || R(/^(youtube|amazon|google) (?:pe|par) (.+?) (?:search karo|dhundo|khojo)$/)) { const f = /^(youtube|amazon|google|gmail|my mail)$/, [site, q] = f.test(m![1]) ? [m![1], m![2]] : [m![2], m![1]]; if (JOIN.test(q)) return null; return rec({ youtube: "youtube.search", amazon: "amazon.search", google: "web.search" }[site] ?? "mail.search", { q }); }
  if (R(/^(?:search(?: for)?|google|look up) (.+)$/)) return JOIN.test(m![1]) || /\b(files?|folders?|documents?|(in|on) (my|the|this|whatsapp|word|excel|teams))\b/.test(m![1]) ? null : rec("web.search", { q: m![1] });
  if (R(/^(?:directions|navigate|route|rasta) (?:to )?(.+?)(?: from (.+))?$/)) return JOIN.test(t) ? null : rec("maps.route", { to: m![1], ...(m![2] ? { from: m![2] } : {}) });
  if (R(/^(?:click|press|tap|select)(?: on)? (.+)$/)) { const c = control(m![1], x.snap); if (c.kind === "many") return { kind: "which", choices: c.items.map(i => i.name) }; return c.kind === "one" ? one([{ do: "press", target: c.el.id }], "click") : { kind: "which", choices: [] }; }
  if (R(/^type (.+) in(?:to)? (?:the )?(?:cell |field |box )?(.+)$/)) { const c = control(m![2], x.snap); if (c.kind === "one" && c.el.name.toLowerCase() === m![2]) return one([{ do: "fill", target: c.el.id, text: m![1] }], "type"); }
  if (R(/^type (.+)$/)) { const s = x.snap, f = s.controls.find(c => c.id === s.focus); if (!f) return { kind: "which", choices: [] }; const i = raw.toLowerCase().indexOf("type "); return one([{ do: "fill", target: f.id, text: raw.slice(i + 5) }], "type"); }
  if (R(/^(?:i want to |i need to )?(?:open|launch|start|run|create|bring|fire|show(?: me)?|take me to|check) (?:up )?(.+)$/) || R(/^(.+?) (?:kholo|kholna|khol do|open karo|start karo|dikhao|chalu karo)$/)) return opening(m![1], x);
  return null;
}
export function instant(raw: string, x: Ctx): Hit {
  if (STOP.test(raw.trim())) return { kind: "stop" };
  const t = command(raw), full = clean(clean(raw).replace(/^((hey|ok|okay|hi) )?jarvis /, "").replace(/^(please|can you|could you) /, "")); if (!t || t.length > 300 || ASK_BRAIN.test(t)) return null;
  // Try the exact words first ("click buy now"), then without trailing politeness ("open chrome please").
  const f = single(full, raw.trim(), x), h = f && !(f.kind === "which" && !f.choices.length && full !== t) ? f : single(t, raw.trim(), x) ?? f; if (h) return h;
  // "open notepad and mute": only when every part is a complete instant command by itself.
  const verb = /^(open|launch|start) /.exec(t)?.[0], parts = t.split(/ (?:and then|then|and|aur) /).map(p => verb && APPS.some(a => a.names.some(n => n.toLowerCase() === p)) ? verb + p : p); if (parts.length < 2 || parts.length > 4) return null;
  const hs = parts.map(p => /^(click|press|tap|select|type|close)/.test(p) ? null : single(p, p, x)); // screen-dependent parts need a fresh look first
  if (hs.some(y => !y || y.kind !== "do" || y.final)) return null;
  return one(hs.flatMap(y => (y as { acts: Act[] }).acts), "chain");
}
