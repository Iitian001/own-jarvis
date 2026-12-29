/** Puts the preview into one file that opens anywhere: node prototypes/look-mind/build.mjs <file> */
import fs from 'node:fs'; import path from 'node:path';
const at = import.meta.dirname, read = (f) => fs.readFileSync(path.join(at, f), 'utf8'); let h = read('index.html');
h = h.replace(/url\((\.\.\/[^)]+woff2)\)/, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(at, f)).toString('base64')})`).replace(/<script src="(\w+\.js)"><\/script>/g, (_, f) => `<script>\n${read(f)}</script>`); if (process.argv[3]) h = h.replace(/\bSam\b/g, process.argv[3]); fs.writeFileSync(process.argv[2], h); console.log(process.argv[2], h.length);
