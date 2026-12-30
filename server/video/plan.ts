/**
 * The plan of a video: the only thing a model writes. Our code checks it here and turns it into work for ffmpeg and the browser.
 * There is no field for arguments, filters or commands: a file is named, and `files.ts` looks whether it may be used.
 * docs/VIDEO.md explains the same format for people and for guides. Change both together.
 */
import * as z from 'zod';

export const SHAPES = { wide: [16, 9], tall: [9, 16], square: [1, 1], portrait: [4, 5] } as const;
export const SCENES = ['intro', 'title', 'list', 'number', 'end'] as const;
export const SOUNDS = ['pop', 'ding', 'whoosh', 'boom', 'click'] as const;
export const TUNES = ['beat', 'calm'] as const;
/** What one plan may ask for. A laptop has to draw it. */
export const MOST = { clips: 80, titles: 60, sounds: 60, seconds: 4 * 3600, drawn: 300, pictures: 12 } as const;

const sec = z.number().min(0).max(36_000), colour = z.string().regex(/^#[\da-fA-F]{6}$/, 'a colour is written like #ff5c40');
const file = z.string().trim().min(1).max(1000).describe('a path ("Videos/x.mp4"), words of its name, or "latest"');
/** Numbers of clips, the first is 1. Then nobody has to add up lengths, also when a silence is taken out. */
const nth = z.number().int().min(1).max(MOST.clips);
const fade = z.number().min(0).max(3).default(0).describe('seconds of cross-fade from the clip before; 0 is a plain cut');

const move = z.strictObject({
  at: sec.default(0).describe('when it begins: the time in the file for a video, as the contact sheet shows it; for a picture the time since it came'),
  x: z.number().min(0).max(1).default(0.5).describe('middle of the view, 0 left to 1 right'), y: z.number().min(0).max(1).default(0.5).describe('0 top to 1 bottom'),
  zoom: z.number().min(1).max(8).default(1), over: z.number().min(0).max(20).default(0).describe('seconds the camera takes to get there; 0 jumps'),
});
const seen = {
  fit: z.enum(['fill', 'whole', 'window']).default('fill').describe('fill: cuts off what does not fit the shape. whole: all of it, with a blurred copy around it. window: a large part of an upright video, with the titles and steps above it instead of over it'),
  window: z.enum(['4:5', '1:1', '4:3', '16:9']).default('4:5').describe('shape of that window; 4:5 fills most of the screen, wider ones keep more of the sides'),
  view: z.array(move).max(24).default([]).describe('the camera, in order of time. Choose it on the contact sheet so that no panel, button or word is cut in half'),
};
const words = (n: number) => z.string().trim().min(1).max(n);

export const Clip = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('video'), file, from: sec.default(0), to: sec.optional().describe('"from" and "to" are times in the file; without "to" up to its end'),
    speed: z.number().min(0.25).max(16).default(1), volume: z.number().min(0).max(3).default(1).describe('of its own sound; 0 is silent'),
    keepSound: z.boolean().default(false).describe('at another speed the sound is left out, unless this is true'),
    silence: z.enum(['keep', 'cut']).default('keep').describe('cut: takes the pauses between the words out'), ...seen, fade,
  }),
  z.strictObject({ type: z.literal('picture'), file, seconds: z.number().min(0.2).max(120).default(3), move: z.enum(['none', 'in', 'out', 'left', 'right']).default('none').describe('a slow camera; "view" is the exact way'), ...seen, fade }),
  z.strictObject({
    type: z.literal('scene'), scene: z.enum(SCENES), text: words(120), second: words(160).optional(), items: z.array(words(80)).max(8).default([]).describe('for list'),
    number: z.number().min(-1e12).max(1e12).optional().describe('for number: counts up to it'), unit: z.string().max(12).default('').describe('for number, such as % or s'),
    seconds: z.number().min(0.5).max(60).default(3), colour: colour.optional().describe('default is the accent of the plan'), fade,
  }),
  z.strictObject({
    type: z.literal('drawing'), html: z.string().max(60_000).default(''), css: z.string().max(60_000).default(''), js: z.string().max(120_000).default('').describe('No internet, files or timers. CSS animations are set to the right time by us; a function frame(t, seconds) is called for every picture'),
    pictures: z.record(z.string().regex(/^[a-z][a-z0-9]{0,20}$/), file).default({}).describe('pictures of the owner by a short name; the page gets them as pictures.name, a data address'), seconds: z.number().min(0.2).max(60), fade,
  }),
  z.strictObject({ type: z.literal('colour'), colour, seconds: z.number().min(0.1).max(60).default(1), fade }),
]);

const when = { at: sec.optional().describe('time in the finished video'), for: z.number().min(0.2).max(3600).optional().describe('seconds'), clips: z.tuple([nth, nth]).optional().describe('instead of at: from the start of this clip to the end of that one') };
export const Title = z.strictObject({
  text: words(240).describe('*stars* around words give them the accent colour; a new line is \\n'), second: words(200).optional().describe('a smaller line under it'), ...when,
  place: z.enum(['top', 'middle', 'bottom', 'foot']).default('top').describe('foot: a small note, at the lower edge or, with a window, just above it'), size: z.enum(['huge', 'big', 'medium', 'small']).default('big'), colour: colour.default('#ffffff'),
  back: z.enum(['none', 'box']).default('none').describe('box: a dark plate behind it, for a busy picture'), appear: z.enum(['rise', 'fade', 'none']).default('rise'),
});
export const PlanInput = z.strictObject({
  name: words(80).optional().describe('of the new file'), shape: z.enum(['same', 'wide', 'tall', 'square', 'portrait']).default('same').describe('same: as the first video. tall is 9:16 for reels'),
  quality: z.enum(['small', 'normal', 'high']).default('normal').describe('small: 720 lines and a small file, for messages'), maxMb: z.number().min(1).max(4000).optional().describe('the file must not be larger'),
  fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(50), z.literal(60)]).optional().describe('leave it out to keep the one of the first video'),
  background: colour.default('#0a0c11'), accent: colour.default('#ff5c40'),
  clips: z.array(Clip).min(1).max(MOST.clips), titles: z.array(Title).max(MOST.titles).default([]),
  steps: z.array(z.strictObject({ name: words(24), clip: nth.describe('it lights up when this clip begins') })).min(2).max(7).optional().describe('a row of small names that shows how far the work is'),
  music: z.strictObject({
    file: file.optional(), own: z.enum(TUNES).optional().describe('made by Jarvis: beat has 120 beats a minute, calm has no drums'), from: sec.default(0).describe('time in the music file'),
    volume: z.number().min(0).max(2).default(1).describe('1 is right for music under a video'), fadeIn: z.number().min(0).max(20).default(0.3), fadeOut: z.number().min(0).max(20).default(1.5),
    duck: z.boolean().default(true).describe('quieter while somebody speaks'), onBeat: z.boolean().default(false).describe('own beat only: makes every clip a little longer or shorter, so the cuts fall on the beat'),
  }).refine((m) => !!m.file !== !!m.own, 'give either "file" or "own"').optional(),
  sounds: z.array(z.strictObject({ sound: z.enum(SOUNDS).optional(), file: file.optional(), at: sec.optional().describe('time in the finished video'), clip: nth.optional().describe('instead of at: when this clip begins'), volume: z.number().min(0).max(3).default(1) })
    .refine((s) => !!s.sound !== !!s.file, 'give either "sound" or "file"').refine((s) => (s.at === undefined) !== (s.clip === undefined), 'give either "at" or "clip"')).max(MOST.sounds).default([]),
  loudness: z.enum(['auto', 'keep', 'even']).default('auto').describe('even: as loud as other reels. auto: even with music, sounds or several videos, else as it was'),
  draft: z.boolean().default(false).describe('true: small and quick, only for looking at it; no file is kept'),
});
export type Plan = z.output<typeof PlanInput>;
export type PlanIn = z.input<typeof PlanInput>;
export type ClipPlan = Plan['clips'][number];
export type Move = z.output<typeof move>;
export type TitlePlan = z.output<typeof Title>;

/** A mistake in the plan. The text goes back to the model, so it says what is wrong and what would be right. */
export class BadPlan extends Error {}
/** What can be seen without opening a file. */
export function lint(p: Plan): void {
  const bad: string[] = [], n = p.clips.length, clip = (i: number, what: string) => { if (i > n) bad.push(`${what} names clip ${i}, but there are only ${n}.`); };
  for (const [i, c] of p.clips.entries()) {
    const at = `Clip ${i + 1}`; if (c.type === 'video' && c.to !== undefined && c.to <= c.from) bad.push(`${at}: "to" (${c.to}) must be after "from" (${c.from}).`);
    if (i === 0 && c.fade) bad.push(`${at}: there is nothing before the first clip that it could fade from.`);
    if ('fit' in c && c.fit === 'window' && p.shape !== 'tall' && p.shape !== 'portrait') bad.push(`${at}: fit "window" needs the shape tall or portrait.`);
    if ('view' in c && c.view.some((m, k) => k > 0 && m.at < c.view[k - 1]!.at)) bad.push(`${at}: the moves in "view" must be in order of time.`);
    if (c.type === 'scene' && c.scene === 'list' && !c.items.length) bad.push(`${at}: a list needs "items".`); if (c.type === 'scene' && c.scene === 'number' && c.number === undefined) bad.push(`${at}: the scene number needs "number".`);
    if (c.type === 'drawing' && !c.html.trim() && !c.js.trim()) bad.push(`${at}: a drawing needs "html" or "js".`); if (c.type === 'drawing' && Object.keys(c.pictures).length > MOST.pictures) bad.push(`${at}: at most ${MOST.pictures} pictures in one drawing.`);
  }
  for (const [i, t] of p.titles.entries()) { const at = `Title ${i + 1}`; if (t.clips && (t.at !== undefined || t.for !== undefined)) bad.push(`${at}: give either "clips" or "at" and "for".`); if (t.clips) { clip(t.clips[1], at); if (t.clips[1] < t.clips[0]) bad.push(`${at}: "clips" must go forward.`); } }
  for (const s of p.steps ?? []) clip(s.clip, `Step "${s.name}"`); if (p.steps?.some((s, i) => i > 0 && s.clip <= p.steps![i - 1]!.clip)) bad.push('The steps must be in the order of their clips.');
  for (const [i, s] of p.sounds.entries()) if (s.clip) clip(s.clip, `Sound ${i + 1}`);
  if (p.music?.onBeat && p.music.own !== 'beat') bad.push('"onBeat" works only with the own music "beat".');
  if (p.clips.reduce((a, c) => a + (c.type === 'scene' || c.type === 'drawing' ? c.seconds : 0), 0) > MOST.drawn) bad.push(`Scenes and drawings may last at most ${MOST.drawn} seconds together.`);
  if (bad.length) throw new BadPlan(bad.join(' '));
}
/** What makes a film of several clips dull, said with every draft. The first film Jarvis cut alone had hard cuts, shots that stood still for twelve seconds and no opening, though it can do all of that (laptop, 30 Dec 2026). `starts`: where each clip begins in the result. */
export function dull(p: Plan, starts: number[], seconds: number): string[] {
  if (p.clips.length < 4) return []; // a cut or a join is what the owner said, and nothing more
  const out: string[] = [], own = (c: ClipPlan): boolean => c.type === 'scene' || c.type === 'drawing', long = (i: number): number => (starts[i + 1] ?? seconds) - starts[i]!, list = (l: number[]): string => l.map((i) => i + 1).join(', ');
  const still = p.clips.flatMap((c, i) => ((c.type === 'video' || c.type === 'picture') && !(c.type === 'picture' && c.move !== 'none') && !c.view.some((m, k) => k > 0 && m.over > 0) && long(i) > 3.5 ? [i] : []));
  if (still.length) out.push(`The camera stands still for more than 3.5 s in clip ${list(still)}: let it move slowly closer or along ("view" with "over"), or cut there.`);
  const slow = p.clips.flatMap((_, i) => (long(i) > 7 ? [i] : [])); if (slow.length) out.push(`Clip ${list(slow)} lasts longer than 7 s: show less of it, faster, or as two shots, one wide and one close.`);
  if (!own(p.clips[0]!) && !own(p.clips[1]!)) out.push('It has no opening of its own: a drawn scene or drawing of 2 to 3 s at the start or right after a first look at the result.');
  if (own(p.clips[0]!)) out.push('It begins with a card: show the finished result for 1 to 2 s first, then the opening.');
  if (!own(p.clips.at(-1)!)) out.push('It just stops: finish with the best picture and a drawn ending.');
  if (p.clips.slice(1).every((c) => !c.fade)) out.push('Every cut is hard: where the subject changes, use a short cross-fade ("fade" 0.3 to 0.6) or a drawn scene between them, with a sound.');
  if (!p.clips.some((c) => own(c) && c !== p.clips[0] && c !== p.clips.at(-1))) out.push('Nothing drawn stands between the parts: a title, a number that counts (only numbers that are true) or a drawing gives each part its beginning.');
  // Windows shows messages in the lower right corner, from about 77 % to the right and 79 % down. Two films had the edge of a chat message in them, the second one in spite of a general warning, so it is worked out here for every view.
  const corner = (m: { x: number; y: number; zoom: number }): boolean => { const h = 0.5 / m.zoom, end = (v: number): number => Math.max(h, Math.min(1 - h, v)) + h; return end(m.x) > 0.78 && end(m.y) > 0.8; };
  const seen = p.clips.flatMap((c, i) => (c.type === 'video' && (!c.view.length || c.view.some(corner)) ? [i] : [])); if (seen.length) out.push(`Clip ${list(seen)} shows the lower right corner of the file's picture. In a screen recording private messages and reminders pop up exactly there, often too short to be on a contact sheet. If this is a screen recording, choose views that end before it: in the middle "zoom" 1.8 or more, or less zoom with a smaller "x" or "y" (x + 0.5 / zoom below 0.78, or y + 0.5 / zoom below 0.8).`);
  if (p.music?.own === 'beat' && !p.music.onBeat) out.push('The cuts do not fall on the beat ("onBeat").');
  return out;
}
