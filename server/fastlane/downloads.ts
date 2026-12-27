/** "Open the last download", "move it to Pictures", "rename it to red mountain": the file that came last, and the file that was meant last. Words only; direct.ts does it with the tools, so the gate and Undo know about each change. */
import { asSaid } from './text.ts';

export type FileWant = { do: 'latest'; open: boolean } | { do: 'moveIt'; to: string } | { do: 'renameIt'; name: string };
const IT = '(?:it|that|this|that file|this file|the file|that picture|this picture|the picture|that photo|the photo|that video|the video|isko|ise|usko|use|is file ko|us file ko)', LAST = '(?:last|latest|newest|most recent)', THING = '(?:download(?:ed (?:file|picture|photo|image|video|thing))?|file (?:that )?(?:i|you|we) (?:just )?downloaded|download(?:ed)? one)';
const PLACE = '(?:my |the )?(desktop|documents?|downloads?|pictures?|photos|music|videos?)(?: folder)?', FULL: Record<string, string> = { desktop: 'Desktop', document: 'Documents', documents: 'Documents', download: 'Downloads', downloads: 'Downloads', picture: 'Pictures', pictures: 'Pictures', photos: 'Pictures', music: 'Music', video: 'Videos', videos: 'Videos' };
/** A name for a file as the owner says it: letters, numbers, spaces, and nothing a path is made of. */
const NAME = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _.()'-]{0,79}$/u, ORDER = /[,;]|\b(?:and|then|aur|phir) (?:open|play|send|move|delete|close|show|put|kholo|bhejo|hatao)\b/;
export function fileWant(t: string, raw: string): FileWant | undefined {
  let m: RegExpExecArray | null;
  if (new RegExp(`^open (?:the |my )?(?:${LAST} ${THING}|file (?:that )?(?:i|you|we) just downloaded|(?:what|the thing) (?:i|you|we) just downloaded)$|^(?:${LAST}|aakhri|akhri) download(?: wali file| ki hui file| file)? (?:kholo|khol do|open karo|dikhao)$|^jo (?:abhi )?download (?:hua|hui|kiya|ki)(?: hai)? (?:wo |woh |use |usko )?(?:kholo|khol do|open karo)$`).test(t)) return { do: 'latest', open: true };
  if (new RegExp(`^(?:what|which file)(?: is| was|s)? (?:the |my )?${LAST} download$|^what did (?:i|you|we) (?:just |last )?download(?: last)?$|^(?:abhi )?kya download hua(?: hai)?$`).test(t)) return { do: 'latest', open: false };
  if ((m = new RegExp(`^(?:move|put|shift|save) ${IT} (?:in|into|to|on) ${PLACE}$`).exec(t)) || (m = new RegExp(`^${IT} (?:ko )?${PLACE} (?:me|mein|main|par|pe) (?:daalo|dalo|daal do|dal do|rakho|rakh do|move karo|move kar do|bhejo|le jao)$`).exec(t))) return { do: 'moveIt', to: FULL[m[1]!]! };
  if ((m = new RegExp(`^(?:rename ${IT}(?: to| as)?|call ${IT}|name ${IT}) (.+)$`).exec(t)) || (m = /^(?:iska|uska|is file ka|us file ka) (?:naam|name) (.+?) (?:rakho|rakh do|kar do|karo)$/.exec(t))) { const name = asSaid(raw, m[1]!, t.endsWith(m[1]!)).replace(/^["“'](.+)["”']$/, '$1').replace(/[.!?]+$/, '').trim(); return NAME.test(name) && !ORDER.test(m[1]!) && !/^(?:me|a day|off)\b/.test(m[1]!) ? { do: 'renameIt', name } : undefined; }
  return undefined;
}
/** Still on its way: the browser writes under such a name until the file is whole. */
export const PARTLY = /\.(?:crdownload|part|partial|download|tmp|opdownload)$|^\.|^Unconfirmed /i;
