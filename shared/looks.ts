import { SHAPE_IDS, type ShapeId } from './settings.ts';

/** What Jarvis can look like: its name, one line about it, and other words for it. How each is drawn: web/src/core/shapes.ts. */
export const SHAPES: Record<ShapeId, { name: string; about: string; words: string[] }> = {
  brain: { name: 'Brain', about: 'A thinking mind. Every thought lights up its own place.', words: ['mind'] },
  cosmos: { name: 'Cosmos', about: 'The first look: threads of light, another shape for everything Jarvis does.', words: ['the first look', 'threads', 'the cosmos', 'the old look', 'your first look', 'your old look'] },
  galaxy: { name: 'Galaxy', about: 'Two great arms of stars around a warm middle.', words: ['milky way', 'stars'] },
  planet: { name: 'Planet', about: 'Continents with the lights of cities, a ring and a moon.', words: ['saturn', 'world', 'earth', 'globe'] },
  helix: { name: 'Helix', about: 'A double strand that turns slowly.', words: ['dna', 'double helix'] },
  lotus: { name: 'Lotus', about: 'Petals of light around a glowing heart.', words: ['flower', 'lotus flower'] },
  crystal: { name: 'Crystal', about: 'Twenty clear faces with a smaller one burning inside.', words: ['gem', 'diamond'] },
  jellyfish: { name: 'Jellyfish', about: 'Swims slowly, with long threads that end in sparks.', words: ['jelly fish', 'medusa'] },
  tree: { name: 'Tree', about: 'Branches that split again and again, with leaves of light.', words: ['tree of light'] },
};
const NAMED = new Map(SHAPE_IDS.flatMap((id) => [id, ...SHAPES[id].words].map((w) => [w, id] as const)));
/** "Look like a galaxy", "change your look to the crystal", "galaxy jaisa ban jao". Whole sentences only, and only what is meant for his own look. */
export function shapeWish(text: string): ShapeId | 'which' | undefined {
  const t = text.toLowerCase().replace(/[.!?]+$/, '').replace(/^(?:hey |ok(?:ay)? )?jarvis[, ]+/, '').replace(/[, ]+(?:please|jarvis)$/, '').replace(/^(?:please|can you|could you) /, '').trim(), of = (w: string): ShapeId | undefined => NAMED.get(w.trim()) ?? NAMED.get(w.replace(/^(?:a|an|the|your) /, '').replace(/ (?:look|shape)$/, '').trim());
  if (/^(?:what|which) (?:looks|shapes) (?:do you have|can you (?:have|take)|are there)$|^(?:change|show me) your (?:looks?|shapes?)$/.test(t)) return 'which';
  const m = /^(?:look|be|become|turn (?:yourself )?into|change (?:yourself )?(?:in)?to|show yourself as) (?:like )?((?:a|an|the|your) .+)$/.exec(t) ?? /^look like (.+)$/.exec(t) ?? /^(?:change|switch|set|make) (?:your|the|jarvis) (?:look|shape|appearance|form) (?:in)?(?:to )?(.+)$/.exec(t) ?? /^(?:use|take|show) the (.+) (?:look|shape)$/.exec(t) ?? /^(.+?) (?:jaisa|jaise|jaisi|ki tarah) (?:ban jao|bano|dikho|dikhna|ho jao)$/.exec(t);
  return m ? of(m[1]!) : undefined;
}
