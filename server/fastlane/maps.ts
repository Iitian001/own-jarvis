/**
 * Control maps for WhatsApp Desktop (WinUI + WebView2), Telegram Desktop (Qt) and Teams (WebView2).
 * Chat text is data. These maps find search, a chat by its name, the composer and Send. They never collect the messages of a chat.
 * Clicks go by name or AutomationId, never by a point: WhatsApp hit-testing lands on WinUI chrome, and Telegram hit-testing lands on the list, not the row.
 */
import type { Control, Look } from '../../shared/index.ts';
import { BROWSERS, norm } from '../screen/review.ts';

export type ChatApp = 'whatsapp' | 'telegram' | 'teams';
export type ChatMap = {
  id: ChatApp; name: string; /** WinUI+WebView2, Qt, or WebView2 */ kit: 'winui-webview2' | 'qt' | 'webview2';
  /** A point click is never used on this app. */ noPoint: true;
  search: RegExp; composer: RegExp; send: string[];
  /** Meeting buttons whose names change with language and mute state. Found by AutomationId. */
  meeting?: Record<string, string>;
};

export const MAPS: Record<ChatApp, ChatMap> = {
  whatsapp: { id: 'whatsapp', name: 'WhatsApp', kit: 'winui-webview2', noPoint: true, search: /^(search\b|ask meta ai\b|खोज)/i, composer: /^(type a message|message$)/i, send: ['Send'] },
  telegram: { id: 'telegram', name: 'Telegram', kit: 'qt', noPoint: true, search: /^(search\b|खोज)/i, composer: /^(write a message|message$|type a message)/i, send: ['Send', 'Send Message'] },
  teams: { id: 'teams', name: 'Microsoft Teams', kit: 'webview2', noPoint: true, search: /^(search\b|type a command|खोज)/i, composer: /^(type a message|message$)/i, send: ['Send'], meeting: { mic: 'microphone-button', hangup: 'hangup-button', camera: 'camera-button', share: 'share-button' } },
};

const APP: Record<ChatApp, RegExp> = {
  whatsapp: /^(whatsapp(\.root)?|applicationframehost)(\.exe)?$/i,
  telegram: /^telegram(\.exe)?$/i,
  teams: /^(ms-teams|msteams|teams)(\.exe)?$/i,
};
const TITLE: Record<ChatApp, RegExp> = { whatsapp: /\bwhatsapp\b/i, telegram: /\btelegram\b/i, teams: /\b(microsoft )?teams\b/i };
const HOST: Record<string, ChatApp> = { 'web.whatsapp.com': 'whatsapp', 'web.telegram.org': 'telegram', 'teams.microsoft.com': 'teams', 'teams.live.com': 'teams', 'teams.cloud.microsoft': 'teams' };

const is = (c: Control, role: string): boolean => c.role.split(' ')[0] === role;
const box = (c: Control): [number, number, number, number] => c.box ?? [0, 0, 0, 0];
const midY = (c: Control): number => box(c)[1] + box(c)[3] / 2;
const right = (c: Control): number => box(c)[0] + box(c)[2];
/** Letters and digits only. "Rahul ❤️" is "rahul". */
export const plain = (s: string): string => norm(s).toLowerCase().replace(/[\ufe00-\ufe0f]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
const DAY = 'today|yesterday|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|tue|wed|thu|fri|sat|sun)';
const TIME = `(?:\\d{1,2}[:.]\\d{2}(?:\\s?[ap]\\.?m\\.?)?|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}|${DAY})`;
/** WhatsApp puts "~" in front of the name somebody gave himself. He is not in the owner's contacts, so he is never "Rahul". */
export const stranger = (s: string): boolean => /^\s*[~∼˜～]/.test(s.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ''));
/** The name of a chat line, without the time or the last message stuck on the end. */
export const chatName = (s: string): string => {
  const n = norm(s).replace(new RegExp(`\\s+${TIME}(?:\\s+.*)?$`, 'iu'), '').replace(/\s+\d+\s+unread.*$/i, '').trim();
  return n || norm(s);
};

/** WinUI chrome that hit-testing reports instead of the WhatsApp page. */
export const WINUI_CHROME = /^(non client input sink window|input sink|microsoft\.ui\..*)$/i;

export function chatApp(l: { app: string; title: string; url?: string }): ChatApp | undefined {
  try { const h = l.url ? new URL(l.url).hostname : ''; if (h && HOST[h]) return HOST[h]; } catch { /* no url */ }
  const app = l.app.replace(/\.exe$/i, '');
  if (BROWSERS.test(l.app)) return TITLE.whatsapp.test(l.title) ? 'whatsapp' : TITLE.telegram.test(l.title) ? 'telegram' : TITLE.teams.test(l.title) ? 'teams' : undefined;
  for (const id of ['whatsapp', 'telegram', 'teams'] as const) if (APP[id].test(l.app) || APP[id].test(app) || ( /^applicationframehost$/i.test(app) && TITLE[id].test(l.title))) return id;
  return TITLE.whatsapp.test(l.title) && /whatsapp/i.test(l.app) ? 'whatsapp' : undefined;
}

export const mapOf = (id: ChatApp): ChatMap => MAPS[id];

const named = (l: Look): Control[] => l.controls.filter((c) => c.box && !WINUI_CHROME.test(c.name) && !(is(c, 'pane') && !c.name.trim()));

/** Search box: the named search field, otherwise the top-most edit that is not the composer. */
export function searchBox(id: ChatApp, l: Look): Control | undefined {
  const m = MAPS[id], all = named(l).filter((c) => is(c, 'edit') && !c.secret);
  return all.find((c) => m.search.test(norm(c.name))) ?? all.filter((c) => !m.composer.test(norm(c.name))).sort((a, b) => box(a)[1] - box(b)[1] || box(a)[0] - box(b)[0])[0];
}

const ROW = /^(row|item|listitem|list item|treeitem|tree item|link)$/i;
/** People and groups in the list. Last messages are cut off the name and never kept. */
export function chatRows(id: ChatApp, l: Look): { ref: string; name: string; line: string; role: string }[] {
  const f = searchBox(id, l), all = named(l), left = f ? right(f) + 40 : 1e9;
  const rows = all.filter((c) => ROW.test(c.role.split(' ')[0]!) && norm(c.name) && (!f || box(c)[1] >= box(f)[1] + box(f)[3] - 4) && box(c)[0] < left);
  const out: { ref: string; name: string; line: string; role: string }[] = [], seen = new Set<string>();
  for (const c of rows.sort((a, b) => box(a)[1] - box(b)[1])) {
    const name = chatName(c.name); if (!plain(name) || seen.has(c.ref)) continue;
    // Nested cells of one line: keep the outer row.
    if (out.some((o) => { const p = all.find((x) => x.ref === o.ref); return p && box(c)[0] >= box(p)[0] && box(c)[1] >= box(p)[1] && right(c) <= right(p) + 2 && box(c)[1] + box(c)[3] <= box(p)[1] + box(p)[3] + 2; })) continue;
    seen.add(c.ref); out.push({ ref: c.ref, name, line: c.name, role: c.role });
  }
  return out;
}

/** The message field of the open chat. Found by role, never by a point. */
export function composer(id: ChatApp, l: Look): Control | undefined {
  const m = MAPS[id], f = searchBox(id, l), all = named(l).filter((c) => is(c, 'edit') && !c.secret && c.ref !== f?.ref);
  return all.find((c) => m.composer.test(norm(c.name))) ?? all.sort((a, b) => box(b)[1] - box(a)[1])[0];
}

export function sendButton(id: ChatApp, l: Look, write?: Control): Control | undefined {
  const want = MAPS[id].send.map((s) => s.toLowerCase()), all = named(l).filter((c) => is(c, 'button') && want.some((w) => norm(c.name).toLowerCase() === w || norm(c.name).toLowerCase().startsWith(w + ' ')));
  if (write) { const near = all.filter((c) => Math.abs(midY(c) - midY(write)) < 40 + box(write)[3] / 2 && right(c) > right(write) - 80); if (near.length === 1) return near[0]; }
  return all.length === 1 ? all[0] : undefined;
}

/** What an app writes after the name in one header line. Only forms that no name has: a bare word like "online" needs a mark in front of it, because "Rahul Online" is somebody else. */
const STATUS = new RegExp(`^(?:\\s*[,;·•|(\\n]\\s*(?:online|available|away|busy|typing(?:…|\\.{3})?)\\)?|\\s*[,;·•|(]?\\s*(?:typing(?:…|\\.{3})|last seen (?:recently|just now|within a (?:week|month)|a long time ago|(?:on |at )?${TIME}(?: at ${TIME})?|\\d+ (?:minutes?|hours?) ago))\\)?)$`, 'iu');
/** True when a header line is exactly this name, or this name and its status. A longer name is another person. */
export function sameChat(line: string, want: string): boolean {
  const l = norm(line), w = norm(want); if (!plain(w) || stranger(line) !== stranger(want)) return false; if (plain(l) === plain(w)) return true;
  return l.toLowerCase().startsWith(w.toLowerCase()) && STATUS.test(l.slice(w.length));
}

/** Header of the open chat: the name above the messages, not a line of the chat list. */
export function openChat(id: ChatApp, l: Look, want: string): boolean {
  const w = composer(id, l), f = searchBox(id, l); if (!w) return false; const rows = new Set(chatRows(id, l).map((r) => r.ref));
  const list = chatRows(id, l), edge = list.length ? Math.max(...list.map((r) => { const x = l.controls.find((k) => k.ref === r.ref); return x ? right(x) : 0; })) : 0;
  const main = named(l).filter((c) => c.ref !== w.ref && c.ref !== f?.ref && !rows.has(c.ref) && midY(c) < box(w)[1] && box(c)[0] >= edge - 8);
  // The name is the first line there. In a group, the name of whoever wrote stands further down and is not the chat.
  const first = (c: Control): boolean => !main.some((o) => o !== c && /^(text|button|heading|link)\b/.test(o.role) && box(o)[1] + box(o)[3] <= box(c)[1] && Math.abs(box(o)[0] - box(c)[0]) < 120 && plain(o.name).length > 2 && !sameChat(o.name, want) && plain(o.name) !== plain(MAPS[id].name));
  return main.some((c) => sameChat(c.name, want) && first(c));
}

export function byAid(l: Look, aid: string): Control | undefined {
  const hit = l.controls.filter((c) => c.aid === aid); return hit.length === 1 ? hit[0] : undefined;
}

/** Teams meeting buttons. Names are inverted ("Unmute mic" means muted) and change with language; the id does not. */
export function meetingButton(l: Look, which: 'mic' | 'hangup' | 'camera' | 'share'): Control | undefined {
  const aid = MAPS.teams.meeting?.[which]; return aid ? byAid(l, aid) : undefined;
}

const KEEP = /^(edit|button|row|item|listitem|list item|treeitem|tree item|tab|link|checkbox|menu|menuitem|combo|document|titlebar|toolbar)$/i;
/** True when this control is a line of the conversation, not a name, a field or a button the map uses. */
export function isHistory(id: ChatApp, l: Look, c: Control): boolean {
  if (c.secret) return false; const role = c.role.split(' ')[0]!;
  if (KEEP.test(role) && (role !== 'text')) {
    if (is(c, 'edit') || is(c, 'button') || is(c, 'tab') || is(c, 'document') || is(c, 'toolbar') || is(c, 'titlebar')) return false;
    if (ROW.test(role) && chatRows(id, l).some((r) => r.ref === c.ref)) return false;
  }
  const write = composer(id, l), list = chatRows(id, l), edge = list.length ? Math.max(...list.map((r) => { const x = l.controls.find((k) => k.ref === r.ref); return x ? right(x) : 0; })) : 0;
  if (write && c.box && box(c)[0] >= edge - 8 && midY(c) < box(write)[1] - 4 && !KEEP.test(role)) return true;
  if (is(c, 'text') && write && c.box && midY(c) < box(write)[1] && (!list.length || box(c)[0] >= edge - 8)) return true;
  if ((is(c, 'list') || is(c, 'group') || is(c, 'custom')) && /message/i.test(c.name)) return true;
  return false;
}

/** A look the model may see: chat names, search, composer, buttons. Never the messages. */
export function withoutHistory(l: Look): Look {
  const id = chatApp(l); if (!id) return l;
  const controls = l.controls.filter((c) => !isHistory(id, l, c)).map((c) => {
    const row = chatRows(id, l).find((r) => r.ref === c.ref); return row && row.line !== row.name ? { ...c, name: row.name } : c;
  });
  return { ...l, controls, text: undefined };
}

/** A point click on these apps is never shown to be safe. */
export function refusesPoint(l: { app: string; title: string; url?: string }): boolean {
  return !!chatApp(l);
}

const SIGN: Record<ChatApp, RegExp> = {
  whatsapp: /^(scan (this|the) qr code|scan to log ?in|log ?in with (your )?phone number|stay logged in)/i,
  telegram: /^log ?in (to telegram )?(by|with) (qr code|phone number|passkey)|^log ?in to telegram\b/i,
  teams: /^(sign in|pick an account|use another account)$/i,
};
const HOW: Record<ChatApp, string> = {
  whatsapp: 'WhatsApp is signed out, so I stopped. Sign in yourself, then ask me again. I never sign in for you.',
  telegram: 'Telegram is signed out, so I stopped. Sign in yourself, then ask me again. I never sign in for you.',
  teams: 'Microsoft Teams is signed out, so I stopped. Sign in yourself, then ask me again. I never sign in for you.',
};
export function signedOutApp(id: ChatApp, l: Look): string | undefined {
  if (chatRows(id, l).length) return undefined;
  return named(l).some((c) => SIGN[id].test(norm(c.name))) ? HOW[id] : undefined;
}
