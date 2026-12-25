// "node scripts/notices.mjs" writes the npm, Rust and model lists in THIRD_PARTY_NOTICES.md again. With --check it only says what is missing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (f) => path.join(root, f);
export const FILE = at('THIRD_PARTY_NOTICES.md');
/** Licences of the Rust crates, from each crate's own Cargo.toml. Cargo.lock does not hold them, so a new crate must be looked up and added here. */
const CRATES = {
  'jpeg-encoder': ['(MIT OR Apache-2.0) AND IJG', 'vstroebel/jpeg-encoder'], memchr: ['Unlicense OR MIT', 'BurntSushi/memchr'], 'unicode-ident': ['(MIT OR Apache-2.0) AND Unicode-3.0', 'dtolnay/unicode-ident'], zmij: ['MIT', 'dtolnay/zmij'],
  itoa: ['MIT OR Apache-2.0', 'dtolnay/itoa'], 'proc-macro2': ['MIT OR Apache-2.0', 'dtolnay/proc-macro2'], quote: ['MIT OR Apache-2.0', 'dtolnay/quote'], syn: ['MIT OR Apache-2.0', 'dtolnay/syn'], serde: ['MIT OR Apache-2.0', 'serde-rs/serde'], serde_core: ['MIT OR Apache-2.0', 'serde-rs/serde'], serde_derive: ['MIT OR Apache-2.0', 'serde-rs/serde'], serde_json: ['MIT OR Apache-2.0', 'serde-rs/json'],
  thiserror: ['MIT OR Apache-2.0', 'dtolnay/thiserror'], 'thiserror-impl': ['MIT OR Apache-2.0', 'dtolnay/thiserror'], ...Object.fromEntries(['webview2-com', 'webview2-com-macros', 'webview2-com-sys'].map((n) => [n, ['MIT', 'wravery/webview2-rs']])),
  ...Object.fromEntries(['windows', 'windows-collections', 'windows-core', 'windows-future', 'windows-implement', 'windows-interface', 'windows-link', 'windows-numerics', 'windows-result', 'windows-strings', 'windows-threading'].map((n) => [n, ['MIT OR Apache-2.0', 'microsoft/windows-rs']])),
};
/** Licences that ask for nothing more than keeping their text. Any other one must be explained by hand under "Needs care". */
const EASY = new Set(['MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'CC0-1.0', 'OFL-1.1', '(BSD-2-Clause AND MIT)', '(MIT OR Apache-2.0)', 'MIT OR Apache-2.0', 'MIT-0', '(MIT OR EUPL-1.1+)']);
const read = (f) => fs.readFileSync(at(f), 'utf8'), byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1);

export function npm(lock = JSON.parse(read('package-lock.json'))) {
  const seen = new Map();
  for (const [k, v] of Object.entries(lock.packages)) { if (!k || v.link) continue; const name = v.name ?? k.slice(k.lastIndexOf('node_modules/') + 13), id = `${name}@${v.version}`, was = seen.get(id); seen.set(id, { name, version: v.version, licence: v.license ?? '', dev: !!(v.dev || v.devOptional) && (was?.dev ?? true) }); }
  return [...seen.values()].sort(byName);
}
/** The screen helper and the Jarvis program; most crates are in both. */
export const crates = (locks = [read('native/windows-hands/Cargo.lock'), read('native/windows-app/Cargo.lock')].join('\n')) => [...new Map([...locks.matchAll(/^\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"\r?\nsource = /gm)].map((m) => [`${m[1]} ${m[2]}`, { name: m[1], version: m[2], licence: CRATES[m[1]]?.[0] ?? '', repo: CRATES[m[1]]?.[1] }])).values()].sort(byName);
export const models = (list = JSON.parse(read('server/voice/manifest.json'))) => Object.entries(list).map(([name, m]) => ({ name, use: m.use, licence: m.licence, files: m.files.map((f) => ({ path: f.path, page: f.url.replace(/\/(?:resolve|releases\/download)\/.*$/, '') })) }));

const npmLine = (p) => `| ${p.name} | ${p.version} | ${p.licence} | [npm](https://www.npmjs.com/package/${p.name}/v/${p.version}) |`, HEAD = '| Name | Version | Licence | Source |\n|---|---|---|---|';
const crateLine = (c) => `| ${c.name} | ${c.version} | ${c.licence} | [crates.io](https://crates.io/crates/${c.name}/${c.version}), ${c.repo} |`;
const modelLine = (m) => `| ${m.name} | ${m.files.map((f) => f.path).join(', ')} | ${m.licence} | ${[...new Set(m.files.map((f) => f.page))].join('<br>')} |`;
const PARTS = {
  npm: () => `${HEAD}\n${npm().filter((p) => !p.dev).map(npmLine).join('\n')}`, 'npm-dev': () => `${HEAD}\n${npm().filter((p) => p.dev).map(npmLine).join('\n')}`,
  rust: () => `${HEAD}\n${crates().map(crateLine).join('\n')}`, models: () => `| Name | Files | Licence | Source |\n|---|---|---|---|\n${models().map(modelLine).join('\n')}`,
};
/** What the file does not say, in plain words. Empty means complete. */
export function missing(text, have = { npm: npm(), crates: crates(), models: models() }) {
  const out = [], lines = new Set(text.split(/\r?\n/)), care = text.split(/^## /m).find((s) => s.startsWith('Needs care')) ?? '';
  for (const p of have.npm) { if (!p.licence) out.push(`npm ${p.name}: no licence stated, look it up`); if (!lines.has(npmLine(p))) out.push(`npm ${p.name} ${p.version}`); if (p.licence && !p.dev && !EASY.has(p.licence) && !care.includes(p.licence)) out.push(`npm ${p.name}: "${p.licence}" is not explained under "Needs care"`); }
  for (const c of have.crates) { if (!c.licence) out.push(`Rust ${c.name}: add its licence to CRATES in scripts/notices.mjs`); else if (!lines.has(crateLine(c))) out.push(`Rust ${c.name} ${c.version}`); }
  for (const m of have.models) if (!lines.has(modelLine(m))) out.push(`model ${m.name}`);
  return out;
}
export const write = (text) => Object.entries(PARTS).reduce((t, [k, f]) => { const re = new RegExp(`(<!-- list:${k} -->)[\\s\\S]*?(<!-- end:${k} -->)`); if (!re.test(t)) throw new Error(`THIRD_PARTY_NOTICES.md has no place for the list "${k}".`); return t.replace(re, (_x, a, b) => `${a}\n${f()}\n${b}`); }, text);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes('--check')) fs.writeFileSync(FILE, write(fs.readFileSync(FILE, 'utf8')));
  const gone = missing(fs.readFileSync(FILE, 'utf8')); if (gone.length) { console.error(`Not in THIRD_PARTY_NOTICES.md:\n  ${gone.join('\n  ')}`); process.exit(1); } console.log(`THIRD_PARTY_NOTICES.md is complete: ${npm().length} npm packages, ${crates().length} Rust crates, ${models().length} voice models.`);
}
