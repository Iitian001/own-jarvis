// The one list of what Jarvis may change in its own code. Everything that is NOT here is protected: the starter, the updater, safety, approvals,
// sign-in, keys, the Windows helper, packages and all existing tests. This file is protected too, so only the owner's own download can change it.
// kind: page = parts of the page, words = pure text rules, prompt = what the model is told, tool = tools that only look something up.
// keep: pieces [from, to] that must stay word for word, because a safety rule depends on them.
export const AREAS = [
  { path: 'web/src/views/talk/', kind: 'page', what: 'the Talk page' },
  { path: 'web/src/views/swarm/', kind: 'page', what: 'the Agents page' },
  { path: 'web/src/views/briefing/', kind: 'page', what: 'the Briefing page' },
  { path: 'web/src/views/missions/', kind: 'page', what: 'the Missions page' },
  { path: 'web/src/views/memory/', kind: 'page', what: 'the Memory page' },
  { path: 'web/src/views/reminders/', kind: 'page', what: 'the Reminders page' },
  { path: 'web/src/parts/cards.tsx', kind: 'page', what: 'the cards on the desk (weather, news, tables)' },
  { path: 'web/src/parts/mission.tsx', kind: 'page', what: 'how missions are shown' },
  { path: 'server/fastlane/grammar.ts', kind: 'words', what: 'sentences that are understood at once, without a model', keep: [['export const STOP =', '\n'], ['export const STOPPISH =', '\n'], ['export function instant(', "return { kind: 'stop' };"]] },
  { path: 'server/fastlane/text.ts', kind: 'words', what: 'how spoken words are cleaned and compared', keep: [] },
  { path: 'server/schedule/when.ts', kind: 'words', what: 'how times such as "tomorrow at 9" are understood' },
  { path: 'server/voice/chunker.ts', kind: 'words', what: 'how an answer is cut into spoken sentences' },
  { path: 'server/brain/persona.ts', kind: 'prompt', what: 'how Jarvis talks', keep: [['- Do not ask for permission in words.', '\n'], ['WHAT YOU TRUST', '`;'], ['- Sending, buying, deleting,', '\n'], ['HOW THE OWNER WANTS YOU TO BE', '\n'], ["const lines = ['[Facts from Jarvis itself.", '\n']] },
  { path: 'server/tools/info.ts', kind: 'tool', what: 'weather, news, markets and other lookups' },
  { path: 'server/tools/calc.ts', kind: 'tool', what: 'the calculator' },
  { path: 'server/tools/briefing.ts', kind: 'tool', what: 'the morning briefing' },
];
/** New tests of Jarvis go here. An existing one is never changed. */
export const NEW_TESTS = 'tests/improved/';

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*$/, CODE = /\.(ts|tsx)$/;
/** A plain relative path: no "..", no drive, no hidden or strange names. The same on Windows and Linux. */
export const plainPath = (rel) => typeof rel === 'string' && rel.length < 200 && rel.split('/').every((p) => NAME.test(p) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p));
export function areaOf(rel) { return AREAS.find((a) => (a.path.endsWith('/') ? rel.startsWith(a.path) : rel === a.path)); }
/** May Jarvis change (or add) this file? Unknown means no. `exists`: the file is already there in the version it starts from. */
export function changeable(rel, exists) {
  if (!plainPath(rel)) return false;
  if (rel.startsWith(NEW_TESTS)) return !exists && /^tests\/improved\/[a-z0-9-]+\.(test|bench)\.ts$/.test(rel);
  const a = areaOf(rel); if (!a) return false;
  if (!a.path.endsWith('/')) return exists;
  const rest = rel.slice(a.path.length); return !rest.includes('/') && (CODE.test(rest) || rest === `${a.path.split('/').at(-2)}.css`);
}
/** The pieces of a file that must stay as they are. Undefined = this file does not have the shape we know, so nothing in it may change. */
export function kept(rel, text) {
  const out = []; for (const [from, to] of areaOf(rel)?.keep ?? []) { const a = text.indexOf(from), b = a < 0 ? -1 : text.indexOf(to, a + from.length); if (b < 0) return undefined; out.push(text.slice(a, b)); } return out;
}
/** Plain words when a safety piece was touched, else undefined. */
export function pieceProblem(rel, was, now) {
  const pieces = kept(rel, was); if (!pieces) return `${rel} does not look the way I know it, so I must not change it.`;
  const count = (t, x) => t.split(x).length - 1, starts = (areaOf(rel)?.keep ?? []).map((k) => k[0]);
  for (const [i, p] of pieces.entries()) if (count(now, p) !== count(was, p) || count(now, starts[i]) !== count(was, starts[i])) return `${rel} has a safety rule that must stay word for word: "${p.trim().slice(0, 80)}".`;
  return undefined;
}
