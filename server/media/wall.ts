/** The picture behind the desktop: what the owner says about it. The work itself is the tool set_wallpaper in module.ts. */
import { topic } from './words.ts';

export type Wall = { about: string } | { it: true } | { back: true };
/** Taken in turn when the owner names nothing. All of them are things free libraries have many good wide pictures of. */
export const THEMES = ['mountain lake', 'milky way', 'aurora borealis', 'forest mist', 'ocean sunset', 'desert dunes', 'snowy mountains', 'autumn forest'];
const WALL = '(?:(?:desktop |screen |laptop |pc )?(?:wallpaper|wall paper|background|backdrop)|desktop picture)', MY = '(?:(?:my|the|a|an|mera|meri|mere|apna) )?', KARO = '(?:karo|kar do|kardo|kar de|kar dena|do|de do)', PUT = '(?:lagao|laga do|laga de|lagana|set (?:karo|kar do)|rakho|rakh do)';
/** Whole sentences. A background of a slide, a page or a picture is something else: those words end the matter. */
export function wallWish(said: string): Wall | undefined {
  const t = said.toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ').replace(/^(?:please |can you |could you |zara )/, '').replace(/ please$/, '').trim(); if (/\b(?:slides?|page|website|scene|blender|document|sheet|video|jarvis|chat|colou?r|music|noise|tab|window)\b/.test(t)) return undefined;
  let m: RegExpExecArray | null = null; const R = (re: string): boolean => !!(m = new RegExp(`^(?:${re})$`).exec(t));
  if (R(`(?:change|put|set|bring|switch|give me) ${MY}(?:old |last |previous )?${WALL} back|(?:bring back|restore|put back|go back to|use) ${MY}(?:old|previous|last) ${WALL}(?: again)?|(?:purana|pehle wala|pichla) ${WALL} (?:wapas )?${PUT}|${MY}${WALL} (?:wapas|pehle jaisa) ${KARO}`)) return { back: true };
  if (R(`(?:set|use|make|put) (?:it|this|that|this picture|that picture|this one|the picture) as ${MY}${WALL}|(?:make|set) (?:it|this|that) ${MY}${WALL}|(?:ise|isko|is(?: ko)?|ye|yeh)(?: photo| picture| tasveer)?(?: ko)? ${WALL} (?:bana do|banao|${PUT})`)) return { it: true };
  if (R(`(?:change|switch|refresh) ${MY}${WALL}|(?:set|put|get|give me|use|find)(?: me)? (?:a |another |some )?(?:new|nice|different|fresh|good|cool|beautiful|another|other) ${WALL}|${MY}(?:naya |nayi |koi )?${WALL} (?:badlo|badal do|badal de|change ${KARO})|(?:naya|koi naya|koi accha|accha) ${WALL} ${PUT}`)) return { about: '' };
  const about = R(`(?:set|put|use|make) (?:a |an |the )?(.+?) (?:as|on) ${MY}${WALL}`) || R(`(?:change|set|switch|turn) ${MY}${WALL} (?:to|into|as) (.+)`) || R(`(?:set|put|use|make|give me|i want|find(?: me)?|show)(?: up)? (?:a |an |the |some )?(?:(?:nice|new|beautiful|cool) )?(.+?) (?:wallpaper|desktop background)(?: on (?:my |the )?(?:desktop|laptop|screen|computer))?`) || R(`${MY}${WALL} (?:me|mein|par|pe|ko) (.+?) ${PUT}`) || R(`(.+?) (?:wala|wali|ka|ki|ke) ${WALL} (?:${PUT}|chahiye)`) || R(`(.+?) (?:ko )?wallpaper (?:bana do|banao|${PUT})`) ? topic(m![1]!.replace(/ (?:wallpaper|picture|photo|image)$/, '').replace(/^(?:a |an |the |some )?(?:(?:picture|photo|image)s? of )?/, '')) : '';
  return about.length >= 3 && about.split(' ').length <= 6 && !/^(?:my|this|that|it|mera|meri|new|other|something)\b/.test(about) ? { about } : undefined;
}
