/** Which model a turn of the owner goes to: a quick one for everyday things, the strong one for things that are made, the best one for 3D, pictures and code (the owner's choice, 29 Dec 2026). It only decides who answers; what needs an OK is decided elsewhere. */
export type Job = 'quick' | 'chat' | 'build';

const SPACE = /\b(?:blender|3[- ]?d|bpy|low[- ]?poly)\b/i;
const MAKE = /\b(?:make|build|create|design|model|sculpt|animate|render|draw|paint|write|rewrite|generate|prepare|compose|develop|code|program|plan|finish|bana(?:o|do|na|de|kar)?|likh(?:o|do|na|de)?)\b/i;
const WORK = /\b(?:ppt|pptx|power ?point|presentation|slides?|slide ?show|deck|paint(?:ing)?|poster|picture|image|drawing|logo|illustration|animation|video|movie|story|poem|song|lyrics|essay|article|blog|report|letter|cv|resume|speech|script|website|web ?page|landing page|app|game|program|code|spreadsheet|excel|chart|dashboard|document|design|scene|business plan|study plan)\b/i;
const ART = /\b(?:paint(?:ing|ed)?|draw(?:ing)?|sketch|portrait)\b/i, CODE = /\b(?:website|web ?(?:page|site|app)|landing page|app|game|program|code|software|refactor|debug)\b/i, TEXT = /\b(?:ppt|pptx|power ?point|presentation|slides?|slide ?show|deck|story|poem|song|lyrics|essay|article|blog|report|letter|cv|resume|speech|spreadsheet|excel|chart|graph|table|document|plan)\b/i;
const HARD = /\b(?:step by step|in detail|think hard|research|analy[sz]e|compare|debug|refactor)\b/i;
/** A sentence that only asks to know something, or opens something, stays quick even if it names a program. */
const ASKS = /^(?:hey |ok |so |and |jarvis,? )*(?:what|who|when|where|why|which|how (?:much|many|old|long|far|do|does|is|are)|is|are|was|does|did|do you|tell me|open|close|show me|play|pause|search|find)\b/i;
/** "Open Paint and draw ..." is not about opening: the work begins after the "and". */ const OPENS = /^(?:hey |ok |so |and |please |jarvis,? )*open (?:up )?[\w .]{2,30}?(?:,| and| then)+ (?:then )?/i, isAsk = (t: string): boolean => ASKS.test(t) && !MAKE.test(t.replace(OPENS, '\0').split('\0')[1] ?? '');
/** Words that carry on with the thing before. */
const ON = /\b(?:go on|carry on|continue|keep going|finish|try again|once more|again|repair|fix|change|instead|bigger|smaller|higher|lower|brighter|darker|more|less|add|remove|replace|move|turn|colou?r|animate|render|save it|do it|make (?:it|them|the)|another one)\b/i;

export function jobOf(text: string, before?: Job): Job {
  const t = text.replace(/\s+/g, ' ').trim(), asks = isAsk(t) && t.length < 160;
  if (!asks && SPACE.test(t) && (MAKE.test(t) || t.length > 160)) return 'build';
  if (!asks && (MAKE.test(t) || /\b(?:refactor|debug|fix)\b/i.test(t)) && (ART.test(t) || CODE.test(t)) && !TEXT.test(t)) return 'build';
  if (!asks && ((MAKE.test(t) && WORK.test(t)) || t.length > 600)) return before === 'build' && !WORK.test(t) ? 'build' : 'chat';
  if (before && before !== 'quick' && !asks && (ON.test(t) || /^(?:yes|yeah|ok|okay|sure|haan?|do so)\b/i.test(t))) return before;
  return HARD.test(t) ? 'chat' : 'quick';
}

/** A whole presentation, paper or 3D scene that is to be made. The fast planner writes a few screen steps and cannot do that: on the laptop it opened an empty Google presentation for "make me a presentation in PowerPoint about ..." and stopped at a button called Presentation (28 Dec 2026). The rules for single orders ("make a new slide called Costs") come before this. */
const WHOLE = /\b(?:ppt|pptx|power ?point|presentation|slide ?show|deck|report|essay|article|paper|story|document|letter|cv|resume|spreadsheet|business plan|study plan)\b/i, SUBJECT = /\b(?:about|on|of|for|from|explaining|explains?|showing|shows?|with|ke baare|par)\b/i;
/** Pictures too: the fast planner said "I can't recreate the Mona Lisa" (28 Dec 2026). The rules for a house, a circle and the like come before this. */ const DRAW = /\b(?:draw|paint|sketch|bana(?:o|do)?)\b.*\S/i, PICTURE = /\b(?:(?:in|open|on|with) (?:ms |microsoft )?paint|painting|portrait|landscape|drawing|sketch|picture)\b/i;
export const wholeWork = (text: string): boolean => { const t = text.replace(/\s+/g, ' ').trim(); return !isAsk(t) && MAKE.test(t) && (SPACE.test(t) || (WHOLE.test(t) && SUBJECT.test(t)) || (DRAW.test(t) && PICTURE.test(t))); };
