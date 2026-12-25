/** AutomationId on a cached control. Names change with language; these ids stay the same within a version of the app.
 * Finding by id never skips review or a yes. Hang-up, send, pay and delete still ask. */

import type { Control, Look } from '../../shared/index.ts';

/** Office ribbon ids that stay the same when the UI language changes. */
export const OFFICE_IDS = ['TabHome', 'FontSize', 'FileSave', 'BackstageView', 'Bold', 'Italic', 'Underline'] as const;
/** Teams meeting buttons. Accessible names are inverted ("Unmute mic" means muted) and localized. */
export const TEAMS_IDS = ['microphone-button', 'hangup-button', 'camera-button', 'share-button', 'chat-button', 'raisehands-button'] as const;

const OFFICE = new Set<string>(OFFICE_IDS), TEAMS = new Set<string>(TEAMS_IDS);

/** English words a person or a plan may use when the visible name is in another language. Only the ids above. */
const ALIAS: Record<string, string> = {
  save: 'FileSave', 'file save': 'FileSave',
  home: 'TabHome', 'home tab': 'TabHome',
  'font size': 'FontSize', fontsize: 'FontSize',
  file: 'BackstageView', backstage: 'BackstageView',
  bold: 'Bold', italic: 'Italic', underline: 'Underline',
  mute: 'microphone-button', unmute: 'microphone-button', microphone: 'microphone-button', mic: 'microphone-button', 'mute mic': 'microphone-button', 'unmute mic': 'microphone-button',
  'hang up': 'hangup-button', hangup: 'hangup-button', 'leave meeting': 'hangup-button',
  camera: 'camera-button', 'turn camera on': 'camera-button', 'turn camera off': 'camera-button',
  share: 'share-button', 'share screen': 'share-button',
  chat: 'chat-button',
  'raise hand': 'raisehands-button', 'raise hands': 'raisehands-button',
};

const officeApp = (app: string): boolean => /^(winword|excel|powerpnt|word|excel|powerpoint)(\.exe)?$/i.test(app);
const teamsApp = (app: string): boolean => /teams/i.test(app);

export const knownId = (id: string): boolean => OFFICE.has(id) || TEAMS.has(id);

/** The AutomationId this query names, if it is an id or a known English alias for this app. */
export function idNamed(query: string, app = ''): string | undefined {
  const q = query.trim(); if (!q) return undefined;
  if (OFFICE.has(q) || TEAMS.has(q)) return q;
  const alias = ALIAS[q.toLowerCase()]; if (!alias) return undefined;
  if (OFFICE.has(alias) && officeApp(app)) return alias;
  if (TEAMS.has(alias) && teamsApp(app)) return alias;
  return undefined;
}

const usable = (c: Control, o: { type?: boolean; role?: string }): boolean =>
  (o.type ? /^(edit|combo|document|textbox|searchbox|spinner|textarea)/.test(c.role) : !/^(text|heading|status|image|window|pane)\b/.test(c.role)) && (!o.role || c.role.startsWith(o.role));

/** Exact AutomationId, one control, or nothing. Never a guess between two. Empty ids never match. */
export function findByAutomationId(l: Look, aid: string, o: { type?: boolean; role?: string } = {}): { hit?: Control; many?: string[] } {
  const want = aid.trim(); if (!want) return {};
  const hits = l.controls.filter((c) => c.automationId === want && usable(c, o));
  if (hits.length === 1) return { hit: hits[0] };
  if (hits.length > 1) return { many: [...new Set(hits.map((c) => c.name || c.automationId || want))] };
  return {};
}
