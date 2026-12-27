/** How word matching does on each set of sentences: npx tsx tests/pick/words-count.ts [show]. With `show` it names the ones it got wrong or left; never look at those of the third set while making it wider. */
import { instant } from '../../server/fastlane/grammar.ts';
import { Picker } from '../../server/pick/picker.ts';
import { byWords } from '../../server/pick/words.ts';
import { COMMANDS, NONE } from './commands.ts';
import { CTX } from './ctx.ts';
import { FRESH } from './fresh.ts';
import { SPOKEN } from './spoken.ts';
const p = new Picker(() => ({ way: 'words', jevPort: 9931, localPort: 9932, limitMs: 900 })), show = process.argv[2];
for (const [name, set] of [['first', COMMANDS], ['second', FRESH], ['spoken', SPOKEN]] as const) {
  let right = 0, wrong = 0; const left: string[] = []; for (const [said, want] of set) { if (instant(said, CTX())) console.log(`  a rule knows it: ${said}`); const x = await p.command(said, CTX(), new AbortController().signal), id = x ? byWords(said) : undefined; if (!x) { if (want !== NONE) left.push(`${want}: ${said}`); } else if (id === want) right++; else { wrong++; if (show) console.log(`  WRONG ${said} -> ${id}, right: ${want}`); } }
  console.log(`${name}: right ${right} of ${set.filter((s) => s[1] !== NONE).length}, wrong ${wrong} of ${set.length}`); if (show === name) console.log(left.map((l) => `  left ${l}`).join('\n'));
}
