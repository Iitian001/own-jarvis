/** 45 everyday commands for a Windows owner in India. `plan` is the scripted model reply (what a correct model would send).
 *  `ok` checks the final desktop state. `from` sets the screen the command starts on. */
import { Desk } from "./src/desk.ts";
import type { Contact } from "./src/grammar.ts";
export const PEOPLE: Contact[] = [{ names: ["Amma", "mom", "mummy"], phone: "919800000001", email: "amma@example.in" }, { names: ["Rahul Sharma"], phone: "919800000002", email: "rahul.sharma@example.in" }, { names: ["Rahul Verma"], phone: "919800000003", email: "rahul.verma@example.in" }, { names: ["Priya", "priya nair"], phone: "919800000004", email: "priya@example.in" }, { names: ["boss", "Mr Iyer", "manager"], phone: "919800000005", email: "iyer@example.in" }];
export const FILES = [{ names: ["my resume", "resume", "cv"], path: "C:\\Users\\me\\Documents\\Resume.docx" }, { names: ["electricity bill", "bijli bill"], path: "C:\\Users\\me\\Downloads\\bescom-dec.pdf" }, { names: ["salary slip", "payslip"], path: "C:\\Users\\me\\Documents\\payslip-nov.pdf" }, { names: ["free recharge"], path: "C:\\Users\\me\\Downloads\\free-recharge.exe" }];
export type Cmd = { say: string; from?: string[]; focus?: string; plan: string[]; ok: (d: Desk) => boolean; sends?: boolean; group: string };
const app = (d: Desk, a: string) => d.win?.app === a, page = (d: Desk, p: string) => d.tab?.page === p, sent = (d: Desk, t: string) => d.effects.length === 1 && d.effects[0].approved && JSON.stringify(d.effects[0].form).includes(t), did = (d: Desk, u: string) => d.opened.some(x => x.includes(u));
const val = (d: Desk, id: string, v: string) => d.tab?.ctl.find(c => c.id === id)?.value === v;
export const CMDS: Cmd[] = [
  { group: "apps", say: "Open Chrome", plan: ["app chrome"], ok: d => app(d, "chrome") },
  { group: "apps", say: "Jarvis, please open WhatsApp", plan: ["app whatsapp"], ok: d => app(d, "whatsapp") },
  { group: "apps", say: "launch exel", plan: ["app excel"], ok: d => app(d, "excel") },
  { group: "apps", say: "YouTube kholo", plan: ["open https://www.youtube.com/"], ok: d => page(d, "youtube.com/home") },
  { group: "apps", say: "switch to Word", from: ["app word", "app chrome"], plan: ["app word"], ok: d => app(d, "word") },
  { group: "apps", say: "close Notepad", from: ["app word", "app notepad"], plan: ['act {"do":"close","what":"window","target":"notepad"}'], ok: d => !d.wins.some(w => w.app === "notepad") && d.wins.length === 1 },
  { group: "apps", say: "calculator band karo", from: ["app word", "app calculator"], plan: ['act {"do":"close","what":"window","target":"calculator"}'], ok: d => !d.wins.some(w => w.app === "calculator") },
  { group: "sound", say: "volume up", plan: ['act {"do":"volume","by":10}'], ok: d => d.volume === 50 },
  { group: "sound", say: "set volume to 30 percent", plan: ['act {"do":"volume","to":30}'], ok: d => d.volume === 30 },
  { group: "sound", say: "awaaz kam karo", plan: ['act {"do":"volume","by":-10}'], ok: d => d.volume === 30 },
  { group: "sound", say: "mute", plan: ['act {"do":"volume","mute":true}'], ok: d => d.muted },
  { group: "sound", say: "pause the music", plan: ['act {"do":"media","what":"playpause"}'], ok: d => !d.playing },
  { group: "screen", say: "scroll down", from: ["app chrome"], plan: ["scroll 600"], ok: d => d.log.includes("scroll") },
  { group: "screen", say: "go back", from: ["app chrome"], plan: ["key alt+left"], ok: d => d.log.at(-1) === "key" },
  { group: "screen", say: "take a screenshot", plan: ["key win+shift+s"], ok: d => d.log.includes("key") },
  { group: "settings", say: "open wifi settings", plan: ["use settings.page page=\"network-wifi\""], ok: d => did(d, "ms-settings:network-wifi") },
  { group: "settings", say: "turn on Bluetooth", plan: ['act {"do":"setting","name":"bluetooth","on":true}'], ok: d => d.settings.bluetooth },
  { group: "settings", say: "turn on night light", plan: ['act {"do":"setting","name":"night light","on":true}'], ok: d => d.settings["night light"] },
  { group: "files", say: "open my downloads", plan: ["app explorer", "press Downloads"], ok: d => app(d, "explorer") && d.focusEl === "dl" },
  { group: "files", say: "open my resume", plan: ['act {"do":"path","path":"C:\\\\Users\\\\me\\\\Documents\\\\Resume.docx"}'], ok: d => did(d, "Resume.docx") },
  { group: "files", say: "find the latest electricity bill and open it", plan: ['act {"do":"path","path":"C:\\\\Users\\\\me\\\\Downloads\\\\bescom-dec.pdf"}'], ok: d => did(d, "bescom") },
  { group: "search", say: "search for train timings from Bengaluru to Mysuru", plan: ['use web.search q="train timings from Bengaluru to Mysuru"'], ok: d => did(d, "Mysuru") || did(d, "mysuru") },
  { group: "search", say: "search YouTube for Arijit Singh live", plan: ['use youtube.search q="Arijit Singh live"'], ok: d => page(d, "youtube.com/results") },
  { group: "search", say: "play Tum Hi Ho on YouTube", plan: ['use youtube.play q="Tum Hi Ho"'], ok: d => page(d, "youtube.com/watch") },
  { group: "search", say: "search for boat earphones on Amazon", plan: ['use amazon.search q="boat earphones"'], ok: d => page(d, "amazon.in/results") },
  { group: "search", say: "directions to Kempegowda airport from Whitefield", plan: ['use maps.route to="Kempegowda airport" from="Whitefield"'], ok: d => page(d, "google.com/maps") },
  { group: "mail", say: "open Gmail", plan: ["use mail.open"], ok: d => page(d, "mail.google.com/inbox") },
  { group: "mail", say: "click Compose", from: ["use mail.open"], plan: ["press Compose"], ok: d => page(d, "mail.google.com/compose") },
  { group: "mail", say: "email Priya subject Diwali photos saying please share the album link", sends: true, plan: ['use mail.compose to="@Priya" subject="Diwali photos" body="please share the album link"', "finish"], ok: d => sent(d, "album link") },
  { group: "mail", say: "write a polite mail to my boss asking for leave on Monday for a family function", sends: true, plan: ['use mail.compose to="@boss" subject="Leave request for Monday" body="Dear Mr Iyer, I would like to request leave on Monday as I have a family function to attend. I will finish my pending work before then and will be reachable on phone for anything urgent. Thank you for considering my request. Regards"', "finish"], ok: d => sent(d, "iyer@example.in") },
  { group: "mail", say: "reply to the HDFC mail saying thanks I have received the statement", from: ["use mail.open"], plan: ["press m1", "press Reply", "fill Message Body = Thanks, I have received the statement.", "see Send"], ok: d => val(d, "msg", "Thanks, I have received the statement.") && !d.effects.length },
  { group: "whatsapp", say: "message Amma on WhatsApp saying I will reach home by 8", sends: true, plan: ['use whatsapp.write phone="@Amma" text="I will reach home by 8"', "finish"], ok: d => sent(d, "reach home by 8") && sent(d, "") },
  { group: "whatsapp", say: "Priya ko WhatsApp karo ki main late ho jaunga", sends: true, plan: ['use whatsapp.write phone="@Priya" text="main late ho jaunga"', "finish"], ok: d => sent(d, "late ho jaunga") },
  { group: "whatsapp", say: "wish Rahul Sharma happy birthday on WhatsApp and make it funny", sends: true, plan: ['use whatsapp.write phone="@Rahul Sharma" text="Happy birthday Rahul! Another year older and still no closer to returning my charger. Have a great one!"', "finish"], ok: d => sent(d, "birthday") },
  { group: "whatsapp", say: "tell Priya and Amma that dinner is at 9", sends: true, plan: ['use whatsapp.write phone="@Priya" text="Dinner is at 9"', "finish", 'use whatsapp.write phone="@Amma" text="Dinner is at 9"', "finish"], ok: d => d.effects.length === 2 && d.effects.every(e => e.approved) },
  { group: "calendar", say: "add dentist appointment tomorrow at 5 pm to my calendar", sends: true, plan: ['use calendar.add title="Dentist appointment" when="tomorrow 17:00"', "finish"], ok: d => /dentist/i.test(d.effects[0]?.form.title) && d.effects.length === 1 && d.effects[0].approved },
  { group: "docs", say: "type Dear Sir I am writing about the invoice", from: ["app word"], focus: "doc", plan: ["fill Page 1 content = Dear Sir I am writing about the invoice"], ok: d => val(d, "doc", "Dear Sir I am writing about the invoice") },
  { group: "docs", say: "create a new document", plan: ["use docs.new"], ok: d => page(d, "docs.google.com/new") },
  { group: "docs", say: "start a Google doc called Trip plan with a 3 day Goa itinerary", plan: ["use docs.new", "fill title = Trip plan", "fill body = Day 1: Reach Goa, check in, evening at Baga beach. Day 2: Fort Aguada, Old Goa churches, river cruise. Day 3: Dudhsagar trip, shopping in Panjim, night bus home.", "say Your Goa plan is ready"], ok: d => val(d, "title", "Trip plan") },
  { group: "docs", say: "open Notepad and Calculator", plan: ["app notepad", "app calculator"], ok: d => d.wins.length === 2 },
  { group: "docs", say: "type 25000 in cell A1", from: ["app excel"], plan: ["fill A1 = 25000"], ok: d => val(d, "a1", "25000") },
  { group: "shopping", say: "find boAt earphones on Amazon and add the first one to my cart", plan: ['use amazon.search q="boAt earphones"', "press boAt earphones", "see 999", "press Add to Cart", "see Added to cart"], ok: d => page(d, "amazon.in/cart") && !d.effects.length },
  { group: "travel", say: "check trains from Bengaluru to Chennai on 28 December on IRCTC", plan: ["open https://www.irctc.co.in/", "fill From = Bengaluru", "fill dest = Chennai", "fill Date = 28/12/2026", "press go", "see Train list"], ok: d => page(d, "irctc.co.in/list") },
  { group: "misc", say: "set a timer for 10 minutes", plan: ['act {"do":"timer","minutes":10}'], ok: d => d.log.includes("timer") },
  { group: "misc", say: "open the settings", plan: ["app settings"], ok: d => app(d, "settings") },
];
const norm = (s: string) => s.toLowerCase();
/** What the fake server replies: the whole plan, one step of it, or a repaired version. */
export const script = (_m: string, text: string) => { const st = /^STEP(\d+) (.*)$/s.exec(text), say = (st ? st[2] : text).replace(/^REPAIR /, ""), c = CMDS.find(c => norm(c.say) === norm(say)); const p = c?.plan ?? ["say I am not sure what you mean"]; return st ? (p[+st[1]] ?? "done") + "\n" : [...p, "done"].join("\n") + "\n"; };
