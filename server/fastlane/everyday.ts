/**
 * More of what the owner says all day, each as a whole sentence: the player of a video, tabs, zoom, a new line.
 * A key that means something else in another program goes only where it is right. The window in front is looked at here; which page is
 * in front is looked at when the step runs (player.ts), because the title of a window tells nothing for sure.
 */
import { BROWSERS } from '../screen/types.ts';
import { wallWish } from '../media/wall.ts';
import type { Act, Ctx, Hit } from './grammar.ts';

export type PlayerAct = Extract<Act, { do: 'player' }>;
const act = (acts: Act[], tag: string): Hit => ({ kind: 'do', lane: 'instant', acts, tag });
const KARO = '(?:karo|kar do|kardo|kar de|kar dena|karna)', IT = '(?:it|this|that|isko|ise|isse|ye|yeh)', VIDEO = '(?:the |this |that )?(?:video|movie|film|clip)', BIT = '(?: a (?:little )?bit| a little| slightly)?', FS = 'full[ -]?screen(?:er)?(?: mode)?', SOUND = '(?:awaaz|awaz|aawaz|sound|audio)';
/** The player's keys move ten seconds at a time, so only tens are understood. */
const TENS: Record<string, number> = { ten: 1, 10: 1, das: 1, twenty: 2, 20: 2, bees: 2, thirty: 3, 30: 3, tees: 3 }, N = `(?:by |for )?(${Object.keys(TENS).join('|')})[ -]?(?:seconds?|secs?)`;

/** Words for the player alone, so that a longer sentence can end with them: "play lofi on YouTube and make it full screen". */
export function playerWords(t: string): PlayerAct | undefined {
  let m: RegExpExecArray | null = null; const R = (re: string): boolean => !!(m = new RegExp(`^(?:${re})$`).exec(t)), times = (): { times?: number } => { const n = TENS[m?.slice(1).find(Boolean) ?? ''] ?? 1; return n > 1 ? { times: n } : {}; };
  if (R(`(?:go |enter |switch to |show )?(?:(?:in|into|to) )?${FS}|(?:make|put|show|watch|play) (?:${IT}|${VIDEO}) (?:(?:in|into|to|on) )?${FS}|${FS} ${KARO}|(?:${IT}|video(?: ko)?) ${FS}(?: (?:me|mein|par|pe))? ${KARO}|${FS} (?:me|mein|par|pe) (?:${KARO}|dikhao|chalao)`)) return { do: 'player', what: 'full' };
  if (R(`(?:exit|leave|close|stop|end|quit|escape|cancel) (?:the )?${FS}|(?:get|come|go) out of (?:the )?${FS}|${FS} (?:band|bandh|khatam) ${KARO}|${FS} (?:hatao|hata do)|${FS} se (?:bahar|baahar)(?: aao| aa jao| nikalo| niklo| jao)?|normal screen(?: ${KARO})?`)) return { do: 'player', what: 'window' };
  if (R(`(un)?mute (?:${IT}|${VIDEO})|(?:${IT}|${VIDEO}|video ko) (un)?mute ${KARO}|(un)?muted|newt (?:${IT}|${VIDEO})`)) return { do: 'player', what: m![1] || m![2] || m![3] ? 'unmute' : 'mute' }; // the engines often write "muted" for "mute it", and "newt the video" for "mute the video"
  if (R(`video (?:ki|ka) ${SOUND} (?:(band|bandh)|chalu|on|wapas|shuru) ${KARO}|turn (?:(off)|on) ${VIDEO}s? ${SOUND}`)) return { do: 'player', what: m![1] || m![2] ? 'mute' : 'unmute' };
  // "go back" and "go forward" alone are the browser's own, and "go ahead" is a yes: these need a number or "a bit".
  if (R(`(?:skip|skipped|jump) (?:ahead|forward)(?: ${N})?${BIT}|(?:go|move) (?:ahead|forward) ${N}|(?:go|move) forward(?: a (?:little )?bit| a little)|fast[ -]?forward(?:ed)?(?: (?:${IT}|${VIDEO}))?(?: ${N})?${BIT}|skip(?:ped)? ${N}(?: ahead| forward)?|forward ${N}|${N} (?:ahead|forward|aage)(?: ${KARO}| jao| badhao)?|(?:video (?:ko )?)?(?:thoda |thodi |zara )?aage (?:${KARO}|badhao|badha do)`)) return { do: 'player', what: 'ahead', ...times() };
  if (R(`(?:skip|skipped|jump) back(?:wards?)?(?: ${N})?${BIT}|(?:go|move) back(?:wards?)? ${N}|(?:go|move) back(?: a (?:little )?bit| a little)|rewind(?: (?:${IT}|${VIDEO}))?(?: ${N})?${BIT}|back ${N}|${N} (?:back|backwards?|peeche|piche|pichhe)(?: ${KARO}| jao| le jao)?|(?:video (?:ko )?)?(?:thoda |thodi |zara )?(?:peeche|piche|pichhe) (?:${KARO}|le jao|lo)`)) return { do: 'player', what: 'back', ...times() };
  // The start of the video. "restart" alone could mean the laptop, and "start over" could mean anything: the video must be named, or "from the beginning".
  if (R(`restart ${VIDEO}|(?:play|start|watch) (?:${IT}|${VIDEO}) (?:again )?(?:from|at) the (?:beginning|start|top)|(?:play|start) (?:again )?from the (?:beginning|start|top)|start ${VIDEO} over|(?:go|jump|skip)(?: back)? to the (?:beginning|start) of ${VIDEO}|(?:video (?:ko )?)?(?:shuru|shuruat|start) se (?:chalao|chala do|play ${KARO}|dikhao|lagao)`)) return { do: 'player', what: 'start' };
  return undefined;
}

/** "New tab". A Notepad gets it as a new, empty document (ScreenControl.blank): which key its tabs take is not known for sure, and an older one has none. In Word and WordPad Ctrl+T moves the paragraph, in Excel it makes a table: never pressed there. */
export function newTab(x: Ctx): Hit | undefined {
  const front = (x.open.find((w) => !w.mine)?.app ?? '').toLowerCase().replace(/\.exe$/, ''); if (/^(winword|excel|powerpnt|wordpad)$/.test(front)) return undefined;
  return act(front === 'notepad' ? [{ do: 'blank' }] : [{ do: 'keys', chord: 'ctrl+t' }], 'tab');
}

const MASK = '(?:in ?cognito|ingonito|encognito|in ?private)';
export function everyday(t: string, x: Ctx): Hit | undefined {
  const p = playerWords(t); if (p) return act([p], 'player');
  let m: RegExpExecArray | null = null; const R = (re: string): boolean => !!(m = new RegExp(`^(?:${re})$`).exec(t)), key = (chord: string, tag: string): Hit => act([{ do: 'keys', chord }], tag);
  const front = x.open.find((w) => !w.mine)?.app ?? '', web = BROWSERS.test(front), pad = /^(notepad|wordpad|testapp)(\.exe)?$/i.test(front), dir = /^explorer(\.exe)?$/i.test(front);

  /* ---------- the laptop's own sound, and whatever plays: these need no window ---------- */
  if (R(`(?:${SOUND}|volume) (?:band|bandh|mute) ${KARO}|sound off|turn off (?:the )?(?:sound|audio)|turn (?:the )?(?:sound|audio) off|mute ${KARO}`)) return act([{ do: 'volume', mute: true }], 'volume');
  if (R(`(?:${SOUND}|volume) (?:chalu|on|wapas|shuru) ${KARO}|sound (?:back )?on|turn on (?:the )?(?:sound|audio)|turn (?:the )?(?:sound|audio) (?:back )?on|unmute ${KARO}`)) return act([{ do: 'volume', mute: false }], 'volume');
  if (R(`(?:full|max|maximum) volume|volume (?:full|max|maximum)(?: ${KARO})?|(?:${SOUND}|volume) full ${KARO}`)) return act([{ do: 'volume', level: 100 }], 'volume');
  if (R(`pause (?:this|that)|paused(?: (?:the )?(?:music|song|video)| it| this| that)?|pause ${KARO}|(?:${VIDEO}|video ko|isko|ise) (?:pause ${KARO}|roko|rok do)|stop(?:ped)? (?:the |this |that )?(?:video|music|song|movie)`)) return act([{ do: 'media', what: 'pause' }], 'media');
  if (R(`(?:continue|resume|keep) playing|(?:continue|resume) (?:${VIDEO}|the music|the song)|play ${KARO}|(?:video|music|song) (?:ko )?(?:chalu ${KARO}|chalao|chala do|play ${KARO}|resume ${KARO})|(?:wapas|phir se) (?:chalao|chala do|play ${KARO})`)) return act([{ do: 'media', what: 'play' }], 'media');
  if (R(`(?:play )?(?:the )?(next|previous) (?:one|wala)|(agla|agli|pichla|pichli|pichhla) (?:wala|video|gaana|gana|song|track)(?: (?:chalao|chala do|lagao|laga do|bajao|play ${KARO}))?`)) return act([{ do: 'media', what: m![1] === 'next' || /^agl/.test(m![2] ?? '') ? 'next' : 'prev' }], 'media');

  const wall = wallWish(t); if (wall) return act([{ do: 'tool', name: 'set_wallpaper', input: wall }], 'wallpaper');
  // A private window needs no browser in front: it is fetched, or started. The ear and the owner write the word in many ways.
  if (R(`(?:open |start |use |go )?(?:up )?(?:to |in |into )?(?:a |an |the )?(?:new )?(?:${MASK}(?: (?:mode|window|tab|browser|page))?|private (?:mode|window|tab|browsing|browser))|(?:${MASK}|private window)(?: (?:mode|window|tab|browser|me|mein))? (?:kholo|khol do|chalu ${KARO}|open ${KARO}|jao)|open (?:google chrome|chrome|edge|microsoft edge|firefox|brave|(?:the |my )?browser) in ${MASK}(?: mode| window)?`)) return act([{ do: 'mask' }], 'tab');

  /* ---------- tabs and the page: where these keys mean that ---------- */
  if (web || pad || dir) {
    if (R(`(?:(?:go|switch|move|change) to |open |show )?(?:the )?next tab(?:oo)?|agla tab|agle tab (?:pe|par|me|mein) (?:jao|chalo)|tab (?:badlo|badal do|change ${KARO})|(?:switch|change) tabs?`)) return key('ctrl+tab', 'tab');
    if (R(`(?:(?:go|switch|move|change)(?: back)? to |open |show )?(?:the )?(?:previous|prev) tab(?:oo)?|(?:pichla|pichhla) tab|pichle tab (?:pe|par|me|mein) (?:jao|chalo)`)) return key('ctrl+shift+tab', 'tab');
    if (R(`(?:ek )?(?:naya|nayi|nai) tab(?: (?:kholo|khol do|open ${KARO}|banao))?|new tab (?:kholo|khol do|open ${KARO})|(?:open )?(?:a |another )?new tab(?:oo|ber|er)`)) return newTab(x); // "new tab" as the engines often write it
  }
  // Ctrl+Shift+T brings the last closed tab back in a browser, and means other things elsewhere.
  if (web && R(`(?:reopen|re-open|restore|bring back) (?:the |that |my )?(?:last closed |last |closed )?tab|open the tab i just closed|bring (?:the |that )tab back|undo (?:close|closing)(?: the)? tab|(?:band kiya hua |band hua )?tab (?:wapas|phir se) (?:kholo|khol do|lao|le aao)`)) return key('ctrl+shift+t', 'tab');
  if (web || dir) {
    if (R(`(?:refreshed|reloaded)(?: (?:the |this )?page)?|(?:refresh|reload) (?:${IT}|this page|the tab|this tab|the website|the site|this site)|(?:(?:page|tab|website|site|${IT}) (?:ko )?)?(?:refresh|reload) ${KARO}`)) return key('f5', 'tab');
    if (R(`(?:peeche|piche|pichhe) (?:jao|chalo)`)) return key('alt+left', 'tab');
    if (R(`aage (?:jao|chalo)`)) return key('alt+right', 'tab');
  }
  // Ctrl and plus is zoom in a browser and in Notepad. In Excel it adds cells, in Word it makes small letters: never there.
  if (web || pad) {
    const MORE = '(?: (?:a )?(?:little )?(?:bit|little|more))?', WHAT = '(?:the |this )?(?:text|page|font|writing|letters|everything)';
    if (R(`zoom in${MORE}|zoom in ${KARO}|zoom ${KARO}|zoom (?:badhao|badha do)|increase (?:the )?zoom|make ${WHAT} (?:a (?:little )?bit |a little )?(?:bigger|larger)|(?:text|page|font) (?:ko )?(?:thoda )?bada ${KARO}`)) return key('ctrl+plus', 'zoom');
    if (R(`zoom out${MORE}|zoom out ${KARO}|zoom kam ${KARO}|zoom (?:ghatao|ghata do)|decrease (?:the )?zoom|sum out|make ${WHAT} (?:a (?:little )?bit |a little )?smaller|(?:text|page|font) (?:ko )?(?:thoda )?(?:chhota|chota) ${KARO}`)) return key('ctrl+minus', 'zoom');
    if (R(`reset (?:the )?zoom|zoom reset(?: ${KARO})?|(?:normal|default|actual|original) (?:zoom|size)|zoom (?:normal|theek) ${KARO}|zoom (?:to |at )?(?:100|hundred|one hundred)(?: ?percent| ?%)?`)) return key('ctrl+0', 'zoom');
  }
  // Enter as a key may send something. A line break that is typed goes only into an editor, and review allows it only in a field with several lines.
  if (pad && R(`(?:new|next) lines?|(?:go|move) to (?:the |a )?(?:next|new) line|(?:start|begin|add|insert) (?:a |the )?(?:new|next) line|line break|(?:nayi|nai|agli) line(?: (?:pe|par|me|mein))?(?: (?:jao|chalo|shuru ${KARO}|${KARO}|do))?`)) return act([{ do: 'type', text: '\n', replace: false }], 'type');
  return undefined;
}
