/**
 * Services the owner uses in the browser: one list for opening, searching, switching to a tab and the choice in Settings.
 * Addresses were opened and seen on 24 Dec 2026 unless marked "home only": there only the well-known front page is used.
 */
import { BROWSERS } from '../screen/types.ts';
import { clean, kept, dist, sim } from './text.ts';

export type Choice = 'app' | 'web';
export type Site = {
  id: string; name: string; /** what a person calls it, small letters, without "web" or "app" */ names: string[]; url: string;
  hosts: string[]; /** several services on one host are told apart by the path */ path?: RegExp;
  /** how the page is called in a tab, between separators */ brand: string;
  /** search address with {q}. Never one that sends something by itself: chatgpt.com/?q= does. */ search?: string;
  /** Start menu name of a program that is the same service */ app?: RegExp;
  /** a program with this name exists, but it is another thing (a sync tool), so the page comes first */ web?: boolean;
};
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
type More = Partial<Omit<Site, 'app'>> & { app?: RegExp | true };
const s = (id: string, name: string, names: string, url: string, more: More = {}): Site => {
  const { app, ...rest } = more; return { id, name, names: [name.toLowerCase(), ...names.split('|').filter(Boolean)], url, hosts: [new URL(url).hostname, ...(more.hosts ?? [])], brand: more.brand ?? esc(name), ...(({ hosts: _h, brand: _b, ...r }) => r)(rest), ...(app ? { app: app === true ? new RegExp(`^${esc(name)}$`, 'i') : app } : {}) };
};
const G = 'https://docs.google.com/';
export const SITES: Site[] = [
  s('whatsapp', 'WhatsApp', 'whats app|व्हाट्सएप|व्हाट्सऐप', 'https://web.whatsapp.com/', { app: /^whatsapp( beta)?$/i }),
  s('telegram', 'Telegram', 'tele gram|टेलीग्राम', 'https://web.telegram.org/', { app: /^telegram( desktop)?$/i, brand: 'telegram|\\d+ (?:new )?(?:notification|message)s?' }),
  s('instagram', 'Instagram', 'insta|इंस्टाग्राम', 'https://www.instagram.com/', { hosts: ['instagram.com'], app: true, search: 'https://www.instagram.com/explore/search/keyword/?q={q}' }),
  s('messenger', 'Messenger', 'facebook messenger|fb messenger|facebook messages', 'https://www.facebook.com/messages/', { hosts: ['www.messenger.com', 'messenger.com'], path: /messenger\.com\/|\/messages/, app: true }),
  s('discord', 'Discord', '', 'https://discord.com/app', { app: true, path: /\/(app|channels|login)/ }), s('slack', 'Slack', '', 'https://app.slack.com/client', { app: true }),
  s('teams', 'Microsoft Teams', 'teams|ms teams', 'https://teams.microsoft.com/v2/', { hosts: ['teams.live.com', 'teams.cloud.microsoft'], app: /^microsoft teams( classic| \([\w ]+\))?$/i }),
  s('googlechat', 'Google Chat', 'gchat|g chat', 'https://chat.google.com/app'), s('googlemessages', 'Google Messages', 'android messages', 'https://messages.google.com/web/conversations', { brand: 'google messages(?: for web)?' }), s('snapchat', 'Snapchat', 'snap chat', 'https://www.snapchat.com/web', { hosts: ['web.snapchat.com'] }),
  s('youtube', 'YouTube', 'you tube|yt|यूट्यूब', 'https://www.youtube.com/', { hosts: ['youtube.com', 'm.youtube.com'], search: 'https://www.youtube.com/results?search_query={q}' }), s('youtubemusic', 'YouTube Music', 'yt music|you tube music', 'https://music.youtube.com/', { search: 'https://music.youtube.com/search?q={q}' }),
  s('blendervideo', 'Blender Video', 'blender videos|blender video site|blenders video site|blend a video|blend her video|blend the video|blended video|blender videoed', 'https://video.blender.org/', { search: 'https://video.blender.org/search?search={q}' }),
  s('spotify', 'Spotify', 'स्पॉटिफाई', 'https://open.spotify.com/', { app: true, search: 'https://open.spotify.com/search/{q}', brand: 'spotify|web player' }), s('netflix', 'Netflix', 'net flix', 'https://www.netflix.com/browse', { hosts: ['netflix.com'], app: true }),
  s('primevideo', 'Prime Video', 'amazon prime|amazon prime video', 'https://www.primevideo.com/', { hosts: ['primevideo.com'], app: /^(amazon )?prime video( for windows)?$/i, search: 'https://www.primevideo.com/search?phrase={q}' }),
  s('hotstar', 'JioHotstar', 'hotstar|jio hotstar|disney hotstar|jio cinema|jiocinema', 'https://www.hotstar.com/in', { hosts: ['hotstar.com', 'www.jiohotstar.com'], brand: 'jiohotstar|hotstar' }), s('jiosaavn', 'JioSaavn', 'jio saavn|saavn', 'https://www.jiosaavn.com/', { hosts: ['jiosaavn.com'], search: 'https://www.jiosaavn.com/search/song/{q}' }),
  s('gaana', 'Gaana', 'gaana dot com', 'https://gaana.com/', { search: 'https://gaana.com/search/{q}' }), s('sonyliv', 'SonyLIV', 'sony liv', 'https://www.sonyliv.com/'), s('zee5', 'ZEE5', 'zee five|zee 5', 'https://www.zee5.com/', { brand: 'zee ?5', search: 'https://www.zee5.com/search?q={q}' }),
  s('gmail', 'Gmail', 'g mail|google mail|my mail|my email|mail|email|inbox|जीमेल', 'https://mail.google.com/', { search: 'https://mail.google.com/mail/u/0/#search/{q}' }), s('drive', 'Google Drive', 'drive|my drive|g drive|गूगल ड्राइव', 'https://drive.google.com/drive/my-drive', { app: /^google drive( for desktop)?$/i, web: true, search: 'https://drive.google.com/drive/search?q={q}' }),
  s('docs', 'Google Docs', 'docs|google doc', `${G}document/u/0/`, { path: /\/document/ }), s('sheets', 'Google Sheets', 'sheets|google sheet', `${G}spreadsheets/`, { path: /\/spreadsheets/ }), s('slides', 'Google Slides', 'slides', `${G}presentation/`, { path: /\/presentation/ }), s('forms', 'Google Forms', 'forms|google form', `${G}forms/`, { path: /\/forms/ }),
  s('calendar', 'Google Calendar', 'calendar|my calendar|गूगल कैलेंडर', 'https://calendar.google.com/'), s('meet', 'Google Meet', 'meet|g meet', 'https://meet.google.com/landing', { brand: 'google meet|meet' }), s('photos', 'Google Photos', 'photos|my photos', 'https://photos.google.com/', { search: 'https://photos.google.com/search/{q}' }),
  s('maps', 'Google Maps', 'maps|google map|गूगल मैप', 'https://www.google.com/maps', { hosts: ['maps.google.com', 'www.google.co.in'], path: /\/maps/, search: 'https://www.google.com/maps/search/?api=1&query={q}' }), s('translate', 'Google Translate', 'translate', 'https://translate.google.com/', { search: 'https://translate.google.com/?sl=auto&text={q}&op=translate' }),
  s('keep', 'Google Keep', 'keep|keep notes', 'https://keep.google.com/'), s('classroom', 'Google Classroom', 'classroom|class room', 'https://classroom.google.com/'), s('contacts', 'Google Contacts', '', 'https://contacts.google.com/'), s('googlenews', 'Google News', '', 'https://news.google.com/', { search: 'https://news.google.com/search?q={q}' }),
  s('google', 'Google', 'google search|गूगल', 'https://www.google.com/', { hosts: ['www.google.co.in'], path: /^https:\/\/[^/]+\/(?:$|\?|webhp|search)/, search: 'https://www.google.com/search?q={q}' }),
  s('outlook', 'Outlook', 'hotmail|outlook mail', 'https://outlook.live.com/mail/', { hosts: ['outlook.office.com', 'outlook.office365.com', 'outlook.cloud.microsoft'], app: /^(microsoft )?outlook( \d+| \((new|classic)\)| classic)?$/i }), s('m365', 'Microsoft 365', 'office 365', 'https://m365.cloud.microsoft/', { brand: 'microsoft 365(?: copilot)?' }), s('onedrive', 'OneDrive', 'one drive', 'https://onedrive.live.com/', { app: true }),
  s('zoom', 'Zoom', '', 'https://app.zoom.us/wc', { app: /^zoom( workplace| meetings)?$/i }), s('notion', 'Notion', '', 'https://app.notion.com/', { hosts: ['www.notion.so'], app: true }), s('canva', 'Canva', 'कैनवा', 'https://www.canva.com/', { hosts: ['www.canva.in', 'canva.com'], app: true, search: 'https://www.canva.com/templates/?query={q}' }), s('figma', 'Figma', '', 'https://www.figma.com/files', { app: true }),
  s('github', 'GitHub', 'git hub|get hub', 'https://github.com/', { search: 'https://github.com/search?q={q}&type=repositories' }), s('stackoverflow', 'Stack Overflow', 'stackoverflow', 'https://stackoverflow.com/questions', { search: 'https://stackoverflow.com/search?q={q}' }),
  s('chatgpt', 'ChatGPT', 'chat gpt|chat g p t|चैटजीपीटी', 'https://chatgpt.com/', { app: true }), s('claude', 'Claude', 'claude ai', 'https://claude.ai/new', { app: true }), s('gemini', 'Gemini', 'google gemini|जेमिनी', 'https://gemini.google.com/app', { brand: '(?:google )?gemini' }), s('perplexity', 'Perplexity', 'perplexity ai', 'https://www.perplexity.ai/', { app: true }), s('copilot', 'Microsoft Copilot', 'copilot|co pilot', 'https://copilot.microsoft.com/', { hosts: ['copilot.com', 'www.copilot.com'], app: /^(microsoft )?copilot$/i }),
  s('linkedin', 'LinkedIn', 'linked in', 'https://www.linkedin.com/feed/', { hosts: ['linkedin.com'], app: true, search: 'https://www.linkedin.com/search/results/all/?keywords={q}' }), s('x', 'X (Twitter)', 'x|twitter|x dot com|ट्विटर', 'https://x.com/home', { hosts: ['twitter.com'], app: /^(x|twitter)$/i, brand: 'x', search: 'https://x.com/search?q={q}' }), s('facebook', 'Facebook', 'fb|face book|फेसबुक', 'https://www.facebook.com/', { hosts: ['facebook.com', 'web.facebook.com'], path: /^https:\/\/[^/]+\/(?!messages)/, app: true }),
  s('threads', 'Threads', 'instagram threads', 'https://www.threads.com/', { hosts: ['www.threads.net'] }), s('reddit', 'Reddit', 'red it', 'https://www.reddit.com/', { hosts: ['reddit.com'], search: 'https://www.reddit.com/search/?q={q}' }), s('pinterest', 'Pinterest', '', 'https://www.pinterest.com/', { hosts: ['in.pinterest.com'], search: 'https://in.pinterest.com/search/pins/?q={q}' }), s('quora', 'Quora', '', 'https://www.quora.com/'),
  s('amazon', 'Amazon', 'amazon india|amazon shopping|अमेज़न', 'https://www.amazon.in/', { hosts: ['amazon.in'], brand: 'amazon\\.in', search: 'https://www.amazon.in/s?k={q}' }), s('flipkart', 'Flipkart', 'flip kart|फ्लिपकार्ट', 'https://www.flipkart.com/', { brand: 'flipkart(?:\\.com)?|online shopping site for mobiles.*', search: 'https://www.flipkart.com/search?q={q}' }), s('myntra', 'Myntra', 'mintra', 'https://www.myntra.com/'), s('meesho', 'Meesho', 'misho', 'https://www.meesho.com/', { search: 'https://www.meesho.com/search?q={q}' }), s('ajio', 'AJIO', 'a jio', 'https://www.ajio.com/', { search: 'https://www.ajio.com/search/?text={q}' }),
  s('swiggy', 'Swiggy', 'swigy|स्विगी', 'https://www.swiggy.com/'), s('zomato', 'Zomato', 'zometo|ज़ोमैटो', 'https://www.zomato.com/'), s('zepto', 'Zepto', 'zepto now', 'https://www.zepto.com/', { search: 'https://www.zepto.com/search?query={q}' }),
  // Home only: these refused the network this list was checked from.
  s('blinkit', 'Blinkit', 'blink it', 'https://blinkit.com/'), s('bigbasket', 'BigBasket', 'big basket', 'https://www.bigbasket.com/'), s('irctc', 'IRCTC', 'i r c t c', 'https://www.irctc.co.in/', { brand: 'irctc.*' }), s('makemytrip', 'MakeMyTrip', 'make my trip', 'https://www.makemytrip.com/'), s('bookmyshow', 'BookMyShow', 'book my show', 'https://in.bookmyshow.com/'),
  s('wikipedia', 'Wikipedia', 'wiki|विकिपीडिया', 'https://en.wikipedia.org/', { hosts: ['hi.wikipedia.org', 'www.wikipedia.org'], search: 'https://en.wikipedia.org/w/index.php?search={q}' }), s('cricbuzz', 'Cricbuzz', 'cric buzz', 'https://www.cricbuzz.com/'), s('cricinfo', 'ESPNcricinfo', 'cricinfo|espn cricinfo', 'https://www.cricinfo.com/', { hosts: ['www.espncricinfo.com'], brand: '(?:espn ?)?cricinfo' }), s('naukri', 'Naukri', 'naukri dot com', 'https://www.naukri.com/', { brand: 'naukri(?:\\.com)?' }),
  s('trello', 'Trello', '', 'https://trello.com/', { app: true }), s('dropbox', 'Dropbox', 'drop box', 'https://www.dropbox.com/home', { app: true, web: true }), s('twitch', 'Twitch', '', 'https://www.twitch.tv/', { search: 'https://www.twitch.tv/search?term={q}' }), s('udemy', 'Udemy', '', 'https://www.udemy.com/'), s('bing', 'Bing', 'bing search', 'https://www.bing.com/', { search: 'https://www.bing.com/search?q={q}' }), s('duckduckgo', 'DuckDuckGo', 'duck duck go', 'https://duckduckgo.com/', { search: 'https://duckduckgo.com/?q={q}' }),
];
const byId = new Map(SITES.map((x) => [x.id, x]));
export const siteById = (id: string): Site | undefined => byId.get(id);
export const flat = kept((x) => clean(x).replace(/[^\p{L}\p{N}\p{M}]/gu, ''));
const exact = new Map(SITES.flatMap((x) => x.names.map((n) => [flat(n), x] as const)));
/** Everyday words and other services that look like a name of ours. */
const OTHER = new Set('discard discards wikimedia twister twisters twitters thread threaded threats notions office360 mydriver mydrivers calender calendars telegraph telegrams messages snapchats canvas canvass interest gamma nation facebooks faceboom classrooms sheetjs translated translates translator translators translatex'.split(' '));
/** A near name counts only when it is long, very close and starts alike: "canvas" is not Canva, "motion" is not Notion, and "discard" is not Discord. */
export const nearEnough = (said: string, score: number): boolean => score === 1 || (score >= 0.85 && flat(said).length >= 6);
export function siteNamed(said: string, strict = false): Site | undefined {
  const hit = exact.get(flat(said)); if (hit || strict || flat(said).length < 6 || OTHER.has(flat(said)) || (/\d/.test(said) && !/\d/.test(flat(said).slice(0, 3)))) return hit;
  const l = SITES.map((x) => ({ x, n: Math.max(0, ...x.names.filter((n) => flat(n)[0] === flat(said)[0]).map((n) => sim(said, n))) })).sort((a, b) => b.n - a.n); return nearEnough(said, l[0]!.n) && l[0]!.n - l[1]!.n > 0.1 ? l[0]!.x : undefined;
}
const HOST = /^(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]{0,60}[a-z0-9])?\.)+(?:com|org|net|in|io|co|ai|dev|app|edu|gov|info|tv|me|uk|eu|ca|au|de|fr|xyz|shop|store|blog|news|so|us))\/?$/;
/** "iso republic.com": a site is written in one word, but said and heard in several. Two to four words that are nothing else in such a sentence. */
const TALK = /^(a|an|the|my|and|or|in|on|at|to|from|for|with|by|aur|new|next|last|first|second|third|other|this|that|tab|tabs|window|page|website|site|link|address|url|app|browser|chrome|edge|firefox|google|search|open|close|go|show|then|also|www|https?|mail|email|message|news)$/;
const oneWord = (s: string): string => { s = s.replace(/_/g, ' '); /* no address has one: the ear writes "iso_republic.com" */ const m = /^((?:[a-z0-9]+ ){1,3}[a-z0-9]+)(\.[a-z.]{2,6})$/.exec(s); return m && !m[1]!.split(' ').some((w) => TALK.test(w)) ? m[1]!.replaceAll(' ', '') + m[2]! : s; };
/** An address the owner said or typed: "flipkart.com", "bbc dot com". Only a plain one, and never one that is nearly but not quite one of ours ("youtub.com" may be a trap). */
export function address(what: string): { site: Site } | { host: string } | undefined {
  const m = HOST.exec(oneWord(clean(what).replace(/^(the|my) /, '').replace(/ (?:dot|point) /g, '.')).replace(/^([a-z0-9-]{2,}) (com+|org|net|co uk|co in)$/, (_, n: string, e: string) => `${n}.${e.replace(/^com+$/, 'com').replace(' ', '.')}`)); // the ear often loses the dot of "bbc.com"
  if (!m || m[1]!.length > 80 || /(^|\.)xn--/.test(m[1]!)) return undefined; const host = m[1]!, bare = host.replace(/^www\./, '');
  const main = bare.split('.')[0]!, named = /^[a-z0-9-]+\.(com|in)$/.test(bare) && bare !== 'amazon.com' ? exact.get(flat(main)) : undefined;
  const site = SITES.find((x) => x.hosts.some((h) => h === host || h === bare || h === `www.${bare}`) && (!x.path || x.path.test(`https://${host}/`))) ?? named; if (site) return { site };
  const reg = (h: string): string => h.split('.').slice(-2).join('.'); if (SITES.some((x) => x.hosts.some((h) => reg(h) === reg(host)))) return { host }; // another part of the same house
  const near = (l: string, n: string): boolean => n.length > 3 && Math.abs(n.length - l.length) < 3 && dist(n, l.replace(/0/g, 'o').replace(/1/g, 'l')) <= (n.length > 6 ? 2 : 1);
  return host.split('.').slice(0, -1).some((l) => SITES.some((x) => x.hosts.some((h) => near(l, reg(h).split('.')[0]!)))) ? undefined : { host };
}
/** The real address decides which service a page is, never its title. */
export const onSite = (x: Site, url: string | undefined): boolean => { try { const u = new URL(url!); return u.protocol === 'https:' && x.hosts.includes(u.hostname) && (!x.path || x.path.test(u.href)); } catch { return false; } };
const SEP = '[-–—|·•:/(\\[]';
/** Invisible signs, "(3) " and "3 new messages" stars in front are not part of a page's name. */
export const plainTitle = (t: string): string => t.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '').replace(/\s+/g, ' ').replace(/^[*•●]?\s*(\(\d+\+?\)\s*)?/, '').trim();
/** Could this tab be that service? Browsers add words after the title ("Audio playing", "Memory usage"), in their own language, so the name may stand between separators. Only a hint: the address is checked after switching. */
export const titled = (x: Site, tab: string): boolean => new RegExp(`(?:^|${SEP}\\s*)(?:${x.brand})(?: web)?\\s*(?:$|${SEP})`, 'i').test(plainTitle(tab)) || (x.id === 'spotify' && / • /.test(tab));
/** The Start menu entry that is this service. */
export const isApp = (x: Site, program: string): boolean => (x.app ? x.app.test(program) : program.toLowerCase() === x.name.toLowerCase());
export const siteOfApp = (program: string): Site | undefined => SITES.find((x) => x.app?.test(program));
export const searchUrl = (x: Site, q: string): string | undefined => x.search?.replace('{q}', encodeURIComponent(q));

/** "whatsapp web", "whatsapp in the browser", "the whatsapp app", "whatsapp browser me": the name, and which of the two was asked for. */
export function asked(what: string): { name: string; how?: Choice } {
  const w = clean(what).replace(/^(the|my|a|an|mera|meri|mere|apna|apni) /, ''); let m: RegExpExecArray | null; const at = address(w); if (at && 'site' in at) return { name: at.site.name, how: 'web' };  if (exact.has(flat(w))) return { name: w }; // "what's app" is a name, not an app called "what's"
  if ((m = /^(?:web ?(?:site|version|page)|web|browser version|page|site) (?:of|for) (?:the )?(.+)$/.exec(w)) || (m = /^web (.+)$/.exec(w)) || (m = /^(.+?) (?:ka |ki |ke )?(?:web ?app|web ?(?:site|version|page|client)|browser version|web|site|page|tab|online)(?: (?:pe|par|me|mein))?$/.exec(w)) || (m = /^(.+?) (?:on|in) (?:the |my |a )?(?:web ?browser|browser|web|internet|web ?version)$/.exec(w)) || (m = /^(.+?) (?:web ?)?browser (?:pe|par|me|mein|main)$/.exec(w)))
    return { name: asked(m[1]!).name, how: 'web' };
  if ((m = /^(?:app|program|desktop version|desktop app) (?:of|for) (?:the )?(.+)$/.exec(w)) || (m = /^(.+?) (?:in|with|as) (?:the |an? )?(?:installed |desktop )?(?:app|application|program)$/.exec(w)) || (m = /^(.+?) (?:ka |ki |ke )?(?:(?:windows |desktop |installed )?(?:app|application|program|software)|desktop(?: version)?)(?: (?:pe|par|me|mein))?$/.exec(w)))
    return { name: m[1]!.replace(/^(the|my|installed) /, ''), how: 'app' };
  return { name: w };
}

const EXES: Record<string, string> = { teams: 'msteams', outlook: 'olk' };
/** Is this window that program? By its file name, or by its title for Store apps. A folder or a document that is called "Instagram" is not it. */
const ownWindow = (x: Site, w: { app: string; names: string[] }): boolean => {
  if (!x.app || BROWSERS.test(w.app)) return false; const e = flat(w.app.replace(/(\.root)?\.exe$/i, '').replace(/desktop$/i, ''));
  return e === 'applicationframehost' ? w.names.some((n) => isApp(x, n)) : e === EXES[x.id] || x.names.some((n) => flat(n) === e);
};
type Around = { apps: string[]; open: { app: string; names: string[] }[]; prefer?(id: string): Choice | undefined };
export type Go = { do: 'site'; id: string } | { do: 'app'; name: string } | { do: 'front'; app: string; name: string };
/** One service, two ways. In this order: its open program, its installed program, and otherwise its web version (which first looks for an open tab). What the owner said now counts more than the choice in Settings. */
export function choose(x: Site, a: Around, how?: Choice): { act: Go; say?: string } {
  const want = how ?? a.prefer?.(x.id), web: Go = { do: 'site', id: x.id }; if (want === 'web' || (x.web && want !== 'app')) return { act: web };
  const win = a.open.find((w) => ownWindow(x, w)); if (win) return { act: { do: 'front', app: win.app, name: a.apps.find((n) => isApp(x, n)) ?? win.names[0]! } };
  const app = a.apps.find((n) => isApp(x, n)); if (app) return { act: { do: 'app', name: app } };
  return { act: web, ...(want === 'app' ? { say: `${x.name} is not installed as a program here, so I opened its web version.` } : {}) };
}
