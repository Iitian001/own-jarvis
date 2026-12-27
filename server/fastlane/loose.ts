/**
 * The same order in the words the rules know. Said loosely ("pause kar do isko", "first one only"), with English and Hindi in any order, or heard a little wrong ("the forst video", "opengov.uk").
 * Each line takes a WHOLE sentence and changes only its form, never what is asked for, so nothing here can make an order out of a remark. What no line knows stays exactly as it was said.
 */
const DO = '(?:karo|kar ?do|kar ?dijiye|kar ?dena|karna|kar|de ?do|lo|le ?lo)', PLAY = '(?:chalao|chala ?do|chala ?dena|laga ?do|lagao|baja ?do|bajao|play karo|play kar ?do)', YT = '(?:you ?tube|you ?tub|u ?tube)', TH = '(?:pe|par|pr|mein|me|main)', PIC = '(?:video|picture|photo|image|pic|one|link|result|song|clip|wala|wali)';
const ORDINAL: Record<string, string> = { forst: 'first', frist: 'first', fist: 'first', furst: 'first', secand: 'second', sekond: 'second', thrid: 'third', therd: 'third', turd: 'third', forth: 'fourth', fourt: 'fourth', fith: 'fifth', fift: 'fifth' };
/** Addresses that really begin with "open". */
const OPENS = /^open(?:ai|table|source|street|weather|map|library|office|culture|clip|cv|dns|vpn|sea|router|access|edition|sky|suse|ssl|stack|gl|bsd|science|learn|education|democracy|secrets|rice|game|play)/i;
const re = (s: string): RegExp => new RegExp(`^(?:${s})$`, 'i');
const LINES: [RegExp, string | ((...m: string[]) => string)][] = [
  // the player and the sound
  [re(`(.+?) (?:ka |ke |ki )?(gaana|gana|gane|gaane|songs?|video) ${PLAY} ${YT} ${TH}`), 'play $1 $2 on YouTube'], [re(`(.+?) ${YT} ${TH} ${PLAY}`), 'play $1 on YouTube'],
  [re('(play|open|click on|click|show) (first|second|third|fourth|fifth|last) (one|video|link|result|picture|photo)(?: only)?'), '$1 the $2 $3'], [re('(play|open) the (first|second|third|fourth|fifth|last) (one|video|link|result) only'), '$1 the $2 $3'],
  [re(`(pehla|pehli|doosra|dusra|doosri|dusri|teesra|tisra|teesri|chautha|chauthi) (?:wala |wali )?(?:video|gaana|gana) (?:play |chalu |start )?${DO}`), '$1 wala video chala do'],
  [re(`(?:video )?(?:thoda |thodi |zara )?(aage|age|peeche|piche|pichhe) ${DO}(?: thoda)?(?: video)?(?: ko)?`), (_, d) => (/^a/i.test(d!) ? 'skip ahead' : 'rewind')],
  [re(`(?:paus[ei]?|ruk|rok) ${DO} (?:isko|ise|isse|usko|video|video ko|yeh|ye)`), 'pause the video'], [re(`(?:wapas|phir se|fir se|dobara|vapas) (?:chalu|play|start|shuru) ${DO}(?: video| isko)?|(?:wapas|phir se|fir se|vapas) (?:chalao|chala do)(?: video| isko)?`), 'resume the video'],
  [re(`(?:awaaz|awaz|sound)(?: ko)? (?:wapas |phir se |fir se )(?:chalu|on|shuru) ${DO}`), 'unmute'], [re(`(mute|unmute) ${DO} (?:isko|ise|usko|video|video ko|awaaz|sound)`), '$1 the video'],
  [re(`${YT} ${TH} (.+?) (?:laga|chala|baja|lagana|chalana|bajana)`), 'play $1 on YouTube'], [re(`(first|second|third|fourth|fifth|last) (one|wala|video|link|result) (play|open) ${DO}`), (_, a, b, c) => `${c} the ${a} ${/wala/i.test(b!) ? 'one' : b}`],
  [re(`(youtube|you tube|spotify|whatsapp|gmail|chrome|google|netflix|hotstar|instagram|notepad|calculator) (?:chala ?do|chalao|chalu ${DO}|laga ?do|lagao|start ${DO}|open ${DO})`), 'open $1'],
  [re(`(awaaz|awaz|volume|sound) (badhao|badha ?do|kam ${DO}|zyada ${DO}) (?:thodi|thoda|zara)`), '$1 thodi $2'], [re('(volume|awaaz|sound)(?: ko)? (ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(?: percent)?(?: (?:pe|par))?(?: .*(?:karo|kar do|rakho|set karo))?'), (_, __, n) => `volume ${{ ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 }[n!.toLowerCase()]}`],
  // the page
  [re(`(?:screen|isko|video)(?: ko)? (?:full|poora|pura) (?:screen )?${DO}|(?:full|poori|puri) screen (?:pe|par) ${DO}`), 'full screen'], [re(`scroll (down|up) ${DO}(?: thoda)?|thoda scroll (down|up) ${DO}`), (_, a, b) => `scroll ${(a ?? b)!.toLowerCase()} a little`],
  [re(`(?:thoda |thodi |zara |aur )+(upar|neeche|niche) (?:scroll )?${DO}`), (_, d) => `scroll ${/^u/i.test(d!) ? 'up' : 'down'}`], [re(`(?:back|wapas|peeche) (?:jao|chalo|le jao)|back ${DO}`), 'go back'],
  [re(`(?:page|website)(?: ke| ka)? (?:sabse )?(?:upar|top)(?: ${TH})? (?:jao|chalo|le jao|chale jao)|(?:ek ?dum|sabse|bilkul|poora) upar (?:jao|chalo|chale jao)(?: page ${TH})?`), 'go to the top'], [re(`(?:page|website)(?: ke| ka)? (?:sabse )?(?:neeche|niche|bottom|end)(?: ${TH})? (?:jao|chalo|le jao|chale jao)|(?:ek ?dum|sabse|bilkul|poora) (?:neeche|niche) (?:jao|chalo|chale jao)(?: page ${TH})?`), 'go to the bottom'],
  [re(`(?:pichle|pichhle|pehle wale|purane) (?:page|site) (?:${TH} )?(?:jao|chalo|wapas jao|le chalo)`), 'go back'], [re(`zoom (?:in )?${DO}(?: thoda)?|thoda zoom (?:in )?${DO}`), 'zoom in'], [re(`zoom out ${DO}(?: thoda)?`), 'zoom out'],
  [re(`(?:yeh|ye|is|iss)(?: wala| wali)? tab(?: ko)? (?:band|close|bandh) ${DO}`), 'close the tab'], [re(`(?:ek )?(?:naya|nayi|new) tab (?:khol ?do|open ${DO}|kholna)`), 'open a new tab'],
  // windows over a page, pictures, fields
  [re(`cookies?(?: wala| wali| ka| ki)?(?: banner| message| window| popup| notice)? (?:hatao|hata ?do|band ${DO}|close ${DO})|cookies?(?: ko)? (?:reject|decline|mana) ${DO}`), 'close the cookie banner'], [re('(close|dismiss|remove) (?:the |this |that )?(?:pulp|pup|pope|popped|pub|bob|poppa) ?up'), '$1 the pop up'],
  [re(`(.+? (?:download|save) ${DO})(?: aur| or)? (?:iska |uska )?naam (?:rakho|rakh ?do|rakhna|do|dedo) (.+)`), '$1 naam $2'], [re(`(?:email|e-mail|mail) (?:wale|wala) (?:box|field|khane) (?:${TH}) (?:likho|likh do|daalo|dalo|type karo) (.+)`), 'email me $1 likho'],
  [re(`(.+?) (?:wale|wala|wali) (?:box|field|khane) (?:${TH}) (?:likho|likh do|daalo|dalo|type karo) (.+)`), '$1 me $2 likho'], [re(`(.+?) (?:ke|k) his+a+b (?:se|say) (?:sort|arrange) ${DO}`), 'sort it by $1'],
  [re('(?:antic|auntick|un tick|on tick|and tick) (.+)'), 'untick $1'],
  // places, programs, corners
  [re('(?:search|find|look)(?: up)? (?:in|on) google(?: for)? (.+)'), 'google $1'], [re(`(?:search|find) ${DO} google ${TH} (.+)|google (?:pe|par|pr|mein|me) (?:(?:search ${DO}|dhundo|dhoondo|dhund ?do|khojo) )?(.+ .+?)(?: (?:search ${DO}|dhundo|dhoondo|dhund ?do|khojo))?`), (_, a, b) => `google ${a ?? b}`],
  [re(`(.+?) se (.+?) (?:tak )?kitn[ai] (?:door|dur) hai(?: (?:rasta|route) (?:dikhao|dikha ?do|batao))?`), 'directions from $1 to $2'],
  [re('left (?:side|me|mein|pe)(?: me| pe)? (.+?)(?: aur| and|,)? right (?:side|me|mein|pe)(?: me| pe)? (.+?) (?:laga ?do|lagao|khol ?do|kholo|rakho|open karo)'), '$1 on the left and $2 on the right'], [re(`(left|right|upar|neeche|top|bottom) (?:wale|wala|side) (?:${TH}) (.+)`), (_, a, b) => `on the ${{ upar: 'top', neeche: 'bottom' }[a!.toLowerCase()] ?? a!.toLowerCase()} ${b}`],
  [re(`note ?pad ${TH} (?:likho|likh do|type karo) (.+)|(?:write|type) (?:in|on) (?:the )?note ?pad (.+)|(?:likho|type karo) note ?pad ${TH} (.+)`), (_, a, b, c) => `open notepad and write ${a ?? b ?? c}`],
  [re(`calculator ${TH} (.+?)(?: ${DO}| batao)?`), 'open calculator and calculate $1'], [re('(.+?) (?:ki|ka) (?:website|site) (?:kholo|khol ?do|open karo)'), 'open $1'],
  [re(`(?:naye|nayi|new|naya) tab ${TH} (.+?) (?:kholo|khol ?do|open ${DO})`), 'open a new tab and open $1'], [re(`(?:doosre|dusre|agle) tab (?:${TH} )?(?:jao|chalo|kholo)`), 'next tab'], [re(`(?:pichle|pichhle) tab (?:${TH} )?(?:jao|chalo|kholo)`), 'previous tab'],
  [re(`(?:yeh |ye |is |iss |isko )?(?:page|site|tab)?(?: ko)? ?(?:refresh|reload) (?:maaro|maro|${DO})`), 'refresh the page'],
  [re('((?:open|start|launch) (?:the |a )?note ?pad (?:and|then|and then)) (?:right|wright|rite) (.+)'), '$1 write $2'], [re('(?:open|show|show me) (?:the |a )?map (?:of|for) (.+)'), 'search for $1 on Google Maps'], [re(`(.+?) ka (?:map|naksha|nakshaa) (?:dikhao|dikha ?do|kholo|khol ?do)`), 'search for $1 on Google Maps'],
];
/** A free part of a line that goes on with a place on the screen, a second sentence or a second order: the line is for ONE order, so it would swallow the rest ("open the map of Tokyo on the top left. Notepad on the right"). */
const MORE = /\b(?:on|in|to|at) (?:the )?(?:(?:top|bottom|upper|lower) ?)?(?:left|right|top|bottom)\b|\b(?:left|right) (?:side|half|me|mein|pe|par|wale|wala)\b|[.!?;] \S|(?:, ?|\b(?:and|then|aur|or|phir|fir|uske baad)(?: then| phir)? )(?:then |and |aur |phir )?(?:please )?(?:open|close|play|pause|search|find|click|press|type|write|scroll|download|save|copy|paste|show|go|make|put|turn|mute|set|start|launch|google|zoom|call|name|rename|move|delete|send|tell|read|tick|untick|fill|\S+ (?:\S+ )?(?:kholo|khol ?do|band karo|chalao|chala ?do|likho|dikhao|karo|kar ?do))\b/i;
/** `text` in known words, or as it was. */
export function loosen(text: string): string {
  const said = text.trim(), head = /^(?:(?:hey|ok|okay|hi)[,.]? )?jarvis[,.!]? /i.exec(said)?.[0] ?? ''; if (said.length > 300 || said.includes('\n') || /\?$/.test(said)) return text;
  let s = said.slice(head.length).replace(/^(?:please|zara|bhai|yaar|arre|arrey|suno|accha|acha)[, ]+/i, '').replace(/^jarvis[, ]+/i, '').replace(/[.!]+$/, '').replace(/(?:[, ]+(?:na|yaar|please|bhai|zara|plz|ji))+$/i, '');
  const joined = /^open((?:[a-z0-9-]+\.)+[a-z]{2,})$/i.exec(s); if (joined && !OPENS.test(s)) return `${head}open ${joined[1]}`; // "open gov.uk" is one word for the ear
  const heard = s; s = s.replace(new RegExp(`\\b(${Object.keys(ORDINAL).join('|')})(?= ${PIC}\\b)`, 'gi'), (w) => ORDINAL[w.toLowerCase()]!);
  for (const [r, to] of LINES) { const m = r.exec(s); if (m && (/\b(?:write|likho)\b/.test(String(to)) || !m.slice(1).some((g) => g && MORE.test(g)))) return head + s.replace(r, to as string); } return s !== heard && /^(?:open|play|click|press|show|download|save|copy|pause|close)\b/i.test(s) ? head + s : text;
}
