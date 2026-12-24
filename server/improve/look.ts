/**
 * The check that reads a change without running it. It works on the syntax tree and compares with the file as it was: a change may use only what the file could do before.
 * Fail-closed: a name, an import or a page element that is not known to be harmless is refused. It is a net, not a proof; a second reader, the owner's yes and the tests come after it.
 */
import type { parseSync } from 'vite';
import { visible } from '../../shared/index.ts';
import { diff } from '../../web/src/lib/diff.ts';
import { areaOf, changeable, NEW_TESTS, pieceProblem } from '../../scripts/changeable.mjs';
import { lookPage } from './page.ts';

export type Change = { path: string; before: string | null; after: string | null };
export type Problem = { file: string; line?: number; text: string };
export type Node = { type: string; start: number; end: number; [k: string]: unknown };
type Find = { id: string; why: string; at: number };

const set = (s: string): Set<string> => new Set(s.trim().split(/\s+/));
/** Global names that only work out a value. Any other one is new power. */
const GLOBALS = set(`Math JSON Object Array String Number Boolean Date RegExp Map Set WeakMap Promise Error TypeError RangeError Intl BigInt Symbol Infinity NaN undefined parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent
  URL URLSearchParams structuredClone clearTimeout clearInterval cancelAnimationFrame AbortSignal AbortController performance TextEncoder TextDecoder Uint8Array Uint16Array Uint32Array Int32Array Float32Array Float64Array`);
/** Names of properties that lead to more power, out of the page, into approvals, or into the inside of Jarvis. */
const MEMBERS = set(`constructor prototype __proto__ __defineGetter__ __defineSetter__ __lookupGetter__ setPrototypeOf getPrototypeOf defineProperty defineProperties getOwnPropertyDescriptor getOwnPropertyDescriptors getOwnPropertyNames caller callee mainModule binding prepareStackTrace raw
  ownerDocument defaultView contentWindow contentDocument getRootNode parentNode parentElement offsetParent closest nextSibling previousSibling nextElementSibling previousElementSibling nativeEvent view click dispatchEvent submit requestSubmit innerHTML outerHTML insertAdjacentHTML srcdoc baseURI attachShadow showModal showPopover requestFullscreen
  setProperty cssText classList setAttribute setAttributeNode append appendChild prepend replaceWith replaceChildren insertBefore insertAdjacentElement adoptNode
  fromCharCode fromCodePoint db gate runs secrets safety audit sessions approvals approval grants grant revoke halted digest ownerPatch authorize execute decide answer kill release setMode ownerText launchKey getState setState subscribe
  prepare pragma transaction spawn spawnSync exec_ execFile execFileSync execSync fork writeFile writeFileSync readFile readFileSync appendFile appendFileSync rm rmSync unlink unlinkSync rename renameSync cp cpSync symlinkSync mkdirSync openSync createWriteStream createReadStream listen env argv migrations`);
/** The doors of the object every part gets. Only the uses that were there before stay. */
const DOORS = set('services http ws bus config tools log settings health onStop undoable provide tryGet track pending card');
/** The building blocks for a tool's questions. zod itself can also build and run code (z.core). */
const ZOD = set('z string number boolean object array enum literal union discriminatedUnion optional nullable record tuple int unknown null undefined strictObject email url iso infer');
/** Keys that only move around or look at something. */
const SAFE_KEYS = /^(ctrl\+(home|end|t|f|0|tab|plus|minus)|alt\+(left|right)|home|end|page(up|down)|f5|f11|escape|tab|up|down|left|right)$/;
/** What a test could use to run programs, write files, swap parts, or count as passed without passing. */
const TESTING = set('run mock snapshot fileSnapshot register module method timers setDefaultSnapshotSerializers setResolveSnapshotPath todo skip only expectFailure execArgv plan');
/** Words that open the same doors when they come as text. */
const WORDS = set(`constructor prototype __proto__ ownerDocument defaultView contentWindow contentDocument nativeEvent innerHTML outerHTML globalThis dangerouslySetInnerHTML setPrototypeOf mainModule getBuiltinModule child_process`);
const ELEMENTS = set(`div span p b i em strong small ul ol li dl dt dd h2 h3 h4 h5 section article aside footer nav table thead tbody tfoot tr td th caption figure figcaption pre code kbd time label input textarea select option optgroup button fieldset legend details summary hr br form progress meter mark sub sup del ins abbr data output svg g path circle line rect polyline polygon ellipse text title defs lineargradient stop`);
const ATTRIBUTES = set('dangerouslySetInnerHTML srcDoc srcdoc src srcSet srcset action formAction formaction ping data xlinkHref href target popover');
const STRICT = set('eval Function globalThis process require module exports __dirname __filename window document self Proxy Reflect WebAssembly fetch XMLHttpRequest WebSocket Worker navigator localStorage sessionStorage indexedDB Buffer');
/** Modules anybody may import more names from. `true` = every name. */
const PURE: Record<string, true | Set<string>> = {
  'shared/index.ts': set('defineTool visible errorText canon output'), zod: new Set([...ZOD, '*', 'default']), react: set('useState useEffect useMemo useCallback useRef useId useLayoutEffect useReducer Fragment memo'), '@phosphor-icons/react': true,
  'web/src/lib/format.ts': true, 'web/src/lib/diff.ts': true, 'web/src/lib/define-view.ts': true, 'web/src/parts/ui.tsx': true, 'web/src/parts/markdown.tsx': true, 'web/src/lib/store.ts': set('useStore go toast fail part'),
};
const TESTS: Record<string, true | Set<string>> = { 'node:assert/strict': true, 'node:assert': true, 'node:test': set('test describe it before after beforeEach afterEach default'), 'react-dom/server': set('renderToStaticMarkup'), react: true, 'shared/index.ts': true };
/** Calls that must not get fewer: taking one away would take a protection or a Stop away. */
const STAY = /^(mark|stopAll|kill|stopTalk|abort|throwIfAborted)$/;
/** What a tool says about itself decides whether Jarvis asks. */
const FACETS = ['risk', 'kind', 'reversible', 'flow', 'target', 'bind', 'preview', 'available', 'undo', 'title'];
/** Labels that decide where text may go and what is trusted. */
const LABELS = set('egress returnsUntrusted readsPrivate readsSecrets persists echoes timeoutMs maxToolCalls trusted untrusted');
const TYPES = /^(typeAnnotation|typeParameters|typeArguments|returnType|superTypeArguments|superTypeParameters)$/;

const isNode = (x: unknown): x is Node => !!x && typeof x === 'object' && typeof (x as Node).type === 'string';
const kids = (n: Node): [string, Node][] => Object.entries(n).flatMap(([k, v]): [string, Node][] => (k === 'parent' || TYPES.test(k) ? [] : Array.isArray(v) ? v.filter(isNode).map((x): [string, Node] => [k, x]) : isNode(v) ? [[k, v]] : []));
const nameOf = (n: unknown): string | undefined => (isNode(n) ? (n.type === 'Identifier' || n.type === 'JSXIdentifier' ? (n.name as string) : n.type === 'Literal' && typeof n.value === 'string' ? n.value : undefined) : undefined);
/** Constant text, also when it is put together from pieces. */
function fold(n: unknown): string | undefined {
  if (!isNode(n)) return undefined; if (n.type === 'Literal') return typeof n.value === 'string' ? n.value : typeof n.value === 'number' ? String(n.value) : undefined;
  if (n.type === 'TemplateLiteral') { const e = (n.expressions as Node[]).map(fold); return e.some((x) => x === undefined) ? undefined : (n.quasis as { value: { cooked: string } }[]).map((q, i) => q.value.cooked + (e[i] ?? '')).join(''); }
  if (n.type === 'BinaryExpression' && n.operator === '+') { const a = fold(n.left), b = fold(n.right); return a === undefined || b === undefined ? undefined : a + b; } if (/^(TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|ParenthesizedExpression)$/.test(n.type)) return fold(n.expression); return undefined;
}
/** Names a pattern brings in. */
function names(p: unknown, out: string[] = []): string[] {
  if (!isNode(p)) return out; if (p.type === 'Identifier') out.push(p.name as string); else if (p.type === 'ObjectPattern') for (const x of p.properties as Node[]) names(x.type === 'RestElement' ? x.argument : x.value, out); else if (p.type === 'ArrayPattern') for (const x of p.elements as (Node | null)[]) names(x, out); else if (p.type === 'AssignmentPattern') names(p.left, out); else if (p.type === 'RestElement') names(p.argument, out); else if (p.type === 'TSParameterProperty') names(p.parameter, out); return out;
}
const bare = (s: Node): Node => (/^Export(Named|Default)Declaration$/.test(s.type) && isNode(s.declaration) ? s.declaration : s);
function declared(list: Node[]): string[] {
  return list.flatMap((x) => { const s = bare(x); if (s.type === 'VariableDeclaration') return (s.declarations as Node[]).flatMap((d) => names(d.id)); if (/^(FunctionDeclaration|ClassDeclaration|TSEnumDeclaration)$/.test(s.type)) return names(s.id); if (s.type === 'ImportDeclaration') return (s.specifiers as Node[]).flatMap((i) => names(i.local)); return []; });
}
/** Names a piece of code reads, without names of properties. */
const reads = (n: Node, key = '', up?: Node): Node[] => (/^TS(Interface|TypeAlias)Declaration$/.test(n.type) ? [] : [...(n.type === 'Identifier' && !(up && ((up.type === 'MemberExpression' && key === 'property' && !up.computed) || (up.type === 'Property' && key === 'key' && !up.computed && !up.shorthand))) ? [n] : []), ...kids(n).flatMap(([k, c]) => reads(c, k, n))]);
/** Surely a number: then it can only reach a place in a list, never the inside of an object. */
function numeric(n: unknown, known: (x: Node) => (Node | null)[], seen = new Set<Node>()): boolean {
  if (!isNode(n)) return false; const num = (x: unknown) => numeric(x, known, seen); if (n.type === 'Literal') return typeof n.value === 'number'; if (n.type === 'UnaryExpression') return /^[-+~]$/.test(String(n.operator)); if (n.type === 'UpdateExpression') return true; if (n.type === 'AssignmentExpression') return n.operator !== '=' && n.operator !== '+=' && !/^(&&|\|\||\?\?)=$/.test(String(n.operator));
  if (n.type === 'BinaryExpression') return n.operator === '+' ? num(n.left) && num(n.right) : /^([-*/%&|^]|\*\*|<<|>>>?)$/.test(String(n.operator)); if (n.type === 'ConditionalExpression') return num(n.consequent) && num(n.alternate); if (/^(TSNonNullExpression|ParenthesizedExpression)$/.test(n.type)) return num(n.expression); if (n.type !== 'Identifier') return false;
  const all = known(n); return all.length > 0 && all.every((v) => { if (v === null) return false; if (seen.has(v)) return true; seen.add(v); return num(v); });
}
/** `var` belongs to the whole function. */
const vars = (n: Node): string[] => (/Function/.test(n.type) ? [] : [...(n.type === 'VariableDeclaration' && n.kind === 'var' ? (n.declarations as Node[]).flatMap((d) => names(d.id)) : []), ...kids(n).flatMap(([, k]) => vars(k))]);

/** "../core/db.ts" as seen from server/tools/info.ts is server/core/db.ts. */
export function resolveImport(file: string, spec: string): string { if (!spec.startsWith('.')) return spec; const out = file.split('/').slice(0, -1); for (const p of spec.split('/')) if (p === '..') out.pop(); else if (p !== '.') out.push(p); return out.join('/'); }

type Parsed = { finds: Find[]; tools: Map<string, { facets: Record<string, string>; deep: Record<string, string>; at: number }>; stay: Map<string, number>; routes: Set<string>; errors: string[]; lineAt(i: number): number; root: Node; covers: Set<string> };
let parser: typeof parseSync | undefined;
async function read(file: string, code: string, css: string): Promise<Parsed> {
  parser ??= (await import('vite')).parseSync; const isTest = file.startsWith(NEW_TESTS), page = file.startsWith('web/'), r = parser(file, code, { lang: file.endsWith('x') ? 'tsx' : 'ts', sourceType: 'module' }), root = r.program as unknown as Node;
  const where = new Map<string, { at: Node; area: Node }[]>(), kind = areaOf(file)?.kind;
  // Where every name gets its value, and in which part of the file that value counts.
  const homes = new Map<string, { area: Node; param: boolean }[]>(), sets: { x: string; at: Node }[] = [], fnArea = (l: Node[]) => l.findLast((s) => /Function|^Program$|^StaticBlock$/.test(s.type))!, area = (l: Node[]) => l.findLast((s) => /Function|^(Program|BlockStatement|SwitchStatement|StaticBlock|For\w*|CatchClause)$/.test(s.type))!;
  const gather = (n: Node, l: Node[]): void => {
    const home = (x: string, a: Node, param = false) => { homes.set(x, [...(homes.get(x) ?? []), { area: a, param }]); };
    if (n.type === 'VariableDeclarator') for (const x of names(n.id)) { home(x, l.at(-1)?.kind === 'var' ? fnArea(l) : area(l)); sets.push({ x, at: n }); } else if (n.type === 'FunctionDeclaration') for (const x of names(n.id)) { home(x, area(l)); sets.push({ x, at: n }); } else if (n.type === 'AssignmentExpression') for (const x of names(n.left)) sets.push({ x, at: n }); else if (/^For(In|Of)Statement$/.test(n.type) && isNode(n.left)) for (const x of n.left.type === 'VariableDeclaration' ? declared([n.left]) : names(n.left)) sets.push({ x, at: n }); else if (/^(CatchClause|FunctionExpression)$/.test(n.type)) for (const x of [...names(n.param), ...names(n.id)]) home(x, n, true); else if (/^(Class|TSEnum)/.test(n.type)) for (const x of names(n.id)) home(x, area(l), true);
    if (/Function/.test(n.type)) for (const p of (n.params as Node[]) ?? []) for (const x of names(p)) home(x, n, true); for (const [, c] of kids(n)) gather(c, [...l, n]);
  }; gather(root, []);
  /** The part of the file whose name is meant at this place: the smallest one around it. */
  const homeOf = (x: string, at: number) => (homes.get(x) ?? []).filter((h) => h.area.start <= at && h.area.end >= at).sort((a, b) => (a.area.end - a.area.start) - (b.area.end - b.area.start))[0]; for (const d of sets) { const h = homeOf(d.x, /^For/.test(d.at.type) ? (d.at.left as Node).start : d.at.start); if (h) where.set(d.x, [...(where.get(d.x) ?? []), { at: d.at, area: h.area }]); }
  /** What a name can be at this place. null = nobody can say (a parameter, a part of something, a turn of a loop). */
  const values = (n: Node): (Node | null)[] => {
    const x = n.name as string, h = homeOf(x, n.start); if (!h || h.param) return [null];
    return (where.get(x) ?? []).filter((d) => d.area === h.area).flatMap(({ at: d }): (Node | null)[] => { if (d.type === 'VariableDeclarator' && isNode(d.id) && d.id.type === 'Identifier') return isNode(d.init) ? [d.init] : []; const op = String(d.operator); if (d.type === 'AssignmentExpression' && nameOf(d.left)) return [op === '=' || op === '+=' ? (d.right as Node) : d]; return [null]; });
  };
  const out: Parsed = { finds: [], tools: new Map(), stay: new Map(), routes: new Set(), errors: r.errors.map((e) => e.message), lineAt: (i) => code.slice(0, i).split('\n').length, root, covers: new Set() }; if (out.errors.length) return out;
  const src = (n: Node) => code.slice(n.start, n.end).replace(/\s+/g, ' ').replace(/,? ?([)\]}])/g, '$1'), stack: Node[] = [], scopes: Set<string>[] = [], powers = new Map<string, string>(), imported = new Set<string>(), zod = new Set<string>(), inner = new Set<string>(), over = coverers(css); out.covers = over;
  const has = (n: string) => scopes.some((s) => s.has(n));
  /** Small functions of the file that use something with power. Calling one with other words is a new use of that power. */
  const strong = new Set<string>();
  const mighty = (x: string, at: number): boolean => { if (!strong.has(x)) return false; const h = homeOf(x, at); return !!h && !h.param && (where.get(x) ?? []).some((d) => d.area === h.area); };
  /** Where the names in a piece of code get their values from. The same words with another value behind a name are something else. */
  const behind = (n: Node, all = false): string => {
    if (page || isTest) return ''; const seen = new Set<Node>(), out: string[] = [], go = (x: Node): void => { for (const w0 of reads(x)) { const w = w0.name as string, h = homeOf(w, w0.start); if (!h) continue; if (h.param) out.push(`${w}: given`); for (const { at: d, area: a } of where.get(w) ?? []) if (a === h.area && !seen.has(d) && !(d.start <= n.start && d.end >= n.end)) { seen.add(d); if (!all && mighty(w, w0.start)) continue; out.push(`${w}: ${src(d)}`); go(d); } } }; go(n); return out.length ? `\n${[...new Set(out)].sort().join('\n')}` : '';
  };
  /** The call around something: the same call as before is fine, a different one is a new use. */
  const around = (n: Node): Node => { for (let i = stack.length - 1; i >= 0; i--) { const s = stack[i]!; if (/^(CallExpression|NewExpression|AssignmentExpression|JSXAttribute)$/.test(s.type)) return s; if (/Function|Statement$|Declaration$/.test(s.type)) break; } return n; };
  const find = (kind: string, n: Node, why: string, id = src(around(n)) + behind(around(n))) => { out.finds.push({ id: `${kind}|${id}`, why, at: n.start }); };

  /** A list or table that is written out right here in the file. */
  const plain = (n: Node): boolean => n.type === 'Identifier' && values(n).length > 0 && values(n).every((v) => v !== null && /^(Object|Array)Expression$/.test(v.type));
  /** Something the owner said: a piece of the sentence, or something that was made from one. */
  const said = (n: Node): boolean => { const seen = new Set<string>(), go = (x: Node): boolean => (x.type === 'MemberExpression' && x.computed === true && numeric(x.property, values)) || kids(x).some(([, k]) => go(k)) || (x.type === 'Identifier' && !seen.has(x.name as string) && (seen.add(x.name as string), (where.get(x.name as string) ?? []).length ? (where.get(x.name as string) ?? []).some(({ at: d }) => isNode(d.init) ? go(d.init) : isNode(d.right) ? go(d.right) : true) : values(x).includes(null))); return go(n); };

  const visit = (n: Node, key: string): void => {
    const up = stack.at(-1), fn = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type); let scope: Set<string> | undefined;
    if (/^(TSInterfaceDeclaration|TSTypeAliasDeclaration)$/.test(n.type)) return;
    if (n.type === 'ThisExpression' && !stack.some((s) => s.type === 'MethodDefinition' || s.type === 'PropertyDefinition')) find('form', n, 'It uses "this" outside of a class. That can be the whole page or a program part.');
    if (n.type === 'Program') scope = new Set([...declared(n.body as Node[]), ...vars(n)]); else if (fn) { scope = new Set([...(n.params as Node[]).flatMap((p) => names(p)), ...names(n.id), ...(isNode(n.body) ? vars(n.body) : [])]); for (const p of n.params as Node[]) { const t = isNode(p.typeAnnotation) ? src(p.typeAnnotation) : ''; if (/ModuleContext|ToolContext|RunHandle|ToolRegistry|\bApp\b/.test(t)) for (const x of names(p)) inner.add(x); } }
    else if (n.type === 'BlockStatement' || n.type === 'StaticBlock') scope = new Set(declared(n.body as Node[])); else if (n.type === 'SwitchStatement') scope = new Set((n.cases as Node[]).flatMap((c) => declared(c.consequent as Node[]))); else if (n.type === 'CatchClause') scope = new Set(names(n.param)); else if (/^For/.test(n.type)) scope = new Set([n.init, n.left].filter(isNode).flatMap((x) => declared([x]))); else if (n.type === 'ClassExpression') scope = new Set(names(n.id));
    if (scope) scopes.push(scope);

    switch (n.type) {
      case 'ImportDeclaration': {
        if (n.importKind === 'type') break; const from = resolveImport(file, (n.source as { value: string }).value), specs = (n.specifiers as Node[]).filter((s) => s.importKind !== 'type'), free = (isTest ? TESTS : PURE)[from], own = isTest ? changeable(from, true) && !from.endsWith('.css') : page ? areaOf(from)?.kind === 'page' : !!areaOf(from) && areaOf(from)!.kind !== 'page';
        const css1 = page && from === file.replace(/[^/]+$/, '') + `${file.split('/').at(-2)}.css`; if (!(n.specifiers as Node[]).length && !css1) find('import', n, `It loads "${from}" only for what that does by itself.`, from);
        for (const s of specs) { const name = s.type === 'ImportSpecifier' ? nameOf(s.imported)! : s.type === 'ImportDefaultSpecifier' ? 'default' : '*', local = nameOf(s.local)!; imported.add(local); if (from === 'zod') { if (name === '*' || name === 'default' || name === 'z') zod.add(local); else if (!ZOD.has(name)) find('import', s, `It uses "${name}" from zod.`, `zod|${name}`); continue; } if (own || free === true || (free instanceof Set && free.has(name))) { if (page && from === 'web/src/lib/store.ts' && name === 'part') powers.set(local, 'part'); continue; } powers.set(local, name); find('import', s, `It uses "${name}" from ${from}, which this file could not do before.`, `${from}|${name}`); }
        if (scope) scopes.pop(); return;
      }
      case 'ExportNamedDeclaration': case 'ExportAllDeclaration': if (isNode(n.source)) find('import', n, 'It passes on another file.'); break;
      case 'ImportExpression': find('import', n, 'It loads code while running.', src(n)); break;
      case 'MetaProperty': find('global', n, 'It asks where its own file is.'); break;
      case 'TSImportEqualsDeclaration': case 'TSExportAssignment': case 'TSModuleDeclaration': case 'Decorator': case 'WithStatement': case 'DebuggerStatement': case 'TSAnyKeyword': find('form', n, `It uses "${n.type}", which I do not allow in a change.`, src(n)); break;
      case 'ExpressionStatement': if (up?.type === 'Program' && !isTest) find('top', n, 'It does something as soon as the file is loaded.', src(n)); break;
      case 'Identifier': {
        const name = n.name as string, prop = up && ((up.type === 'MemberExpression' && key === 'property' && !up.computed) || (up.type === 'Property' && key === 'key' && !up.computed) || (/^(MethodDefinition|PropertyDefinition)$/.test(up.type) && key === 'key') || /^(ImportSpecifier|ExportSpecifier|LabeledStatement|BreakStatement|ContinueStatement|TSEnumMember)$/.test(up.type));
        if (isTest && imported.has(name) && /^(test|it|describe|before|after|beforeEach|afterEach)$/.test(name) && up?.type !== 'ImportSpecifier' && up?.type !== 'ImportDefaultSpecifier' && !(up?.type === 'CallExpression' && key === 'callee')) find('test', n, `A test may only call "${name}(...)", nothing inside of it.`);
        if (/[^\x20-\x7e]/.test(name)) find('form', n, `The name "${name}" uses letters that can look like others.`, name);
        if (prop) { if (isTest && TESTING.has(name)) find('test', n, `A test may not use "${name}".`); if (!page && !isTest && DOORS.has(name) && !(name === 'card' && kind === 'tool' && up?.type === 'MemberExpression' && nameOf(up.object) === 'c')) find('member', n, `It uses "${name}", which leads into the inside of Jarvis.`); if (MEMBERS.has(name)) find('member', n, `It uses "${name}", which leads into the inside of Jarvis or out of the page.`); break; }
        if (zod.has(name) && !(up?.type === 'MemberExpression' && key === 'object' && !up.computed && ZOD.has(nameOf(up.property) ?? ''))) { find('power', n, `It uses "${name}" for something else than describing what a tool gets.`); break; }
        if (key !== 'id' && mighty(name, n.start)) { find('power', n, `It uses "${name}" in a new way. That reaches the network or the inside of Jarvis. If you changed a variable that has the same name as one used there, give yours another name.`); break; }
        if (STRICT.has(name) && key !== 'label') { find('global', n, `It uses "${name}".`); break; }
        if (powers.has(name) && has(name)) { if (powers.get(name) !== 'part' || !(up?.type === 'CallExpression' && key === 'callee')) find('power', n, `It uses "${name}" in a new way.`); }
        else if (inner.has(name) && has(name) && !(up?.type === 'MemberExpression' && key === 'object' && /^(signal|report|card)$/.test(nameOf(up.property) ?? '')) && !names(up?.type === 'ArrowFunctionExpression' ? { type: 'ArrayPattern', elements: up.params } : undefined).includes(name)) find('power', n, `It uses the inside of Jarvis ("${name}") in a new way.`);
        else if (!has(name) && !GLOBALS.has(name)) find('global', n, `It uses "${name}", which I do not know as harmless.`); break;
      }
      case 'MemberExpression': if (n.computed) { const k = fold(n.property); if (k !== undefined ? !/^\d+$/.test(k) : !numeric(n.property, values)) find('key', n, k !== undefined || /['"`]/.test(src(n.property as Node)) ? 'It reaches a property by a name that is put together.' : 'It reaches a property by a name that nobody can see here. For a place in a list write list[+i] or list.at(i), for a lookup use a Map.', src(n) + behind(n.property as Node) + (n.object && plain(n.object as Node) ? '' : behind(n.object as Node))); } break;
      case 'Property': if (up?.type === 'ObjectPattern' && (n.key as Node).type === 'Literal') { const k = String((n.key as Node).value); if (MEMBERS.has(k) || DOORS.has(k)) find('member', n, `It takes "${k}" out of something.`); }
        if (LABELS.has(nameOf(n.key) ?? '') && !n.computed) { const k = `${nameOf(n.key)!}: ${src(n.value as Node)}`; out.stay.set(k, (out.stay.get(k) ?? 0) + 1); }
        if (n.computed) { const k = fold(n.key); if (up?.type === 'ObjectPattern' || k !== undefined) find('key', n, 'It reaches a property by a name that is put together.', src(n)); }
        if (page && (nameOf(n.key) === 'zIndex' || (nameOf(n.key) === 'position' && !/^(static|relative|sticky)$/.test(fold(n.value) ?? '?')))) find('cover', n, 'It could lie over a question or the Stop button.', src(n));
        if (!page && !isTest && nameOf(n.key) === 'do' && up?.type === 'ObjectExpression') { const what = fold(n.value), o = up, at = (o.properties as Node[]).find((x) => nameOf(x.key) === 'chord'); if (what === undefined || (o.properties as Node[]).some((x) => x.type !== 'Property')) find('act', o, `It hides what a sentence does on the computer: ${src(o)}.`, src(o)); if (what === 'keys' && at && !SAFE_KEYS.test(fold(at.value) ?? '')) find('act', o, `It presses keys that can do more than move around: ${src(o)}.`, src(o)); if (!/^(path|press|type|finish|app|use|site|closeSite|chat|prefer|play|front)$/.test(what ?? '')) break; const fixed = (o.properties as Node[]).find((x) => x.type === 'Property' && nameOf(x.key) !== 'do' && (fold(x.value) !== undefined || !said(x.value as Node))); if (fixed) find('act', o, `It makes a sentence always do one fixed thing on the computer: ${src(o)}.`, src(o)); } break;
      case 'AssignmentExpression': case 'UpdateExpression': case 'UnaryExpression': { if (n.type === 'UnaryExpression' && n.operator !== 'delete') break; let t = (n.left ?? n.argument) as Node; let deep = false; while (isNode(t) && t.type === 'MemberExpression') { t = t.object as Node; deep = true; } const x = nameOf(t); if (deep && page && /\.style\b/.test(src((n.left ?? n.argument) as Node))) find('cover', n, 'It changes how something lies on the page, past the style rules.', src(n)); if (deep && x && (imported.has(x) || !has(x))) find('shared', n, `It changes "${x}", which other parts of Jarvis use too.`, src(n)); break; }
      case 'CallExpression': case 'NewExpression': {
        const c = n.callee as Node, m = c.type === 'MemberExpression' ? nameOf(c.property) : nameOf(c), on = c.type === 'MemberExpression' ? nameOf(c.object) : undefined;
        if (m && STAY.test(m)) out.stay.set(m, (out.stay.get(m) ?? 0) + 1); if (on && imported.has(on) && /^(set|add|delete|clear|push|pop|shift|unshift|splice|sort|reverse|fill|register|copyWithin)$/.test(m ?? '')) find('shared', n, `It changes "${on}", which other parts of Jarvis use too.`, src(n));
        if (on === 'Object' && /^(assign|freeze|seal|preventExtensions)$/.test(m ?? '') && !(isNode((n.arguments as Node[])[0]) && (n.arguments as Node[])[0]!.type === 'ObjectExpression')) find('shared', n, 'It changes an object in place.', src(n));
        if (nameOf(c) && powers.get(nameOf(c)!) === 'part') { const route = fold((n.arguments as Node[])[0]); if (route) out.routes.add(route); if (!route || !/^GET \/api\/[a-z]+(\/:id)?$/.test(route) || /auth|provider|key|mcp|settings|approv|grant|audit/.test(route)) find('route', n, `It asks Jarvis for "${route ?? 'something not fixed'}", which this page could not do before.`, route ?? src(n)); }
        if (!page && on === 'Object' && /^(values|entries|assign)$/.test(m ?? '') && !((n.arguments as Node[])[0] && ['ObjectExpression', 'CallExpression'].includes((n.arguments as Node[])[0]!.type)) && !plain((n.arguments as Node[])[0] ?? n)) find('key', n, 'It goes through everything inside of an object that comes from somewhere else.', src(n) + behind(n));
        if (!page && !isTest && (m === 'defineTool' || (c.type === 'MemberExpression' && m === 'register'))) { const a = (n.arguments as Node[])[0], o = m === 'defineTool' ? a : a?.type === 'CallExpression' && nameOf(a.callee) === 'defineTool' ? a : undefined; if (!o || (m === 'defineTool' && (o.type !== 'ObjectExpression' || (o.properties as Node[]).some((x) => x.type !== 'Property' || x.computed) || fold((o.properties as Node[]).find((x) => nameOf(x.key) === 'name')?.value) === undefined))) find('form', n, 'It makes a tool in a way that hides its name or what it does.', src(n)); }
        if (!page && !isTest && m === 'rec') { const l = n.arguments as Node[], o = l[1]; if (fold(l[0]) === undefined || o?.type !== 'ObjectExpression' || (o.properties as Node[]).some((x) => x.type !== 'Property' || !said(x.value as Node))) find('act', n, `It makes a sentence always do one fixed thing on the computer: ${src(n)}.`, src(n)); }
        if (/^set(Timeout|Interval)$/.test(m ?? '') && fold((n.arguments as Node[])[0]) !== undefined) find('form', n, 'It runs text as code.', src(n));
        break;
      }
      case 'ObjectExpression': { const p = Object.fromEntries((n.properties as Node[]).flatMap((x) => (x.type === 'Property' && nameOf(x.key) ? [[nameOf(x.key)!, x] as const] : []))), name = p.name && fold(p.name.value); if (name && p.description && p.run) out.tools.set(name, { at: n.start, facets: Object.fromEntries(FACETS.map((f) => [f, p[f] ? src(p[f]!) : ''])), /* a risk or label kept in a constant or a helper counts too */ deep: Object.fromEntries(FACETS.map((f) => [f, p[f] ? src(p[f]!) + behind(p[f]!, true) : ''])) }); break; }
      case 'JSXOpeningElement': { const e = nameOf(n.name); if (e && /^[a-z]/.test(e) && !ELEMENTS.has(e.toLowerCase())) find('page', n, `It puts <${e}> on the page.`, e); if (!e && !/^[A-Z]\w*(\.\w+)*$/.test(src(n.name as Node))) find('page', n, 'It puts something unknown on the page.', src(n.name as Node)); break; }
      case 'JSXAttribute': { const a = nameOf(n.name) ?? src(n.name as Node); if (ATTRIBUTES.has(a) && !/^href="#[\w/-]*"$/.test(src(n))) find('page', n, `It sets "${a}", which can load or open something.`, src(n)); break; }
      case 'JSXSpreadAttribute': find('page', n, 'It passes on values nobody can see here.', src(n)); break;
      case 'Literal': case 'TemplateElement': case 'JSXText': case 'BinaryExpression': case 'TemplateLiteral': {
        const v = n.type === 'JSXText' ? String(n.value) : n.type === 'TemplateElement' ? String((n.value as { cooked?: string }).cooked ?? '') : fold(n); if (v === undefined) break;
        for (const w of v.match(/[A-Za-z_]{4,}/g) ?? []) if (WORDS.has(w)) find('text', n, `It holds the word "${w}".`, w); for (const u of v.match(/\b(?:https?|wss?|file|ms-[a-z-]+|javascript|data):[^\s"'<>]*/gi) ?? []) if (u.length > 6) find('address', n, `It holds an address that was not there before: ${u.slice(0, 120)}.`, u);
        if (/\b(create|alter|drop)\s+(table|index|trigger|view)\b|\binsert\s+into\b|\bdelete\s+from\b/i.test(v)) find('text', n, 'It holds a command for the database.', v); if (/\/api\//.test(v) && page && !(up?.type === 'CallExpression' && nameOf(up.callee) && powers.get(nameOf(up.callee)!) === 'part')) find('route', n, `It names a door of Jarvis: ${v.slice(0, 80)}.`, v);
        if (page && over.size && n.type !== 'JSXText' && v.length < 200 && stack.at(-1)?.type !== 'ImportDeclaration') for (const c of v.split(/\s+/)) if (over.has(c) && (!/^(start|switch|strip|bits|caption)$/.test(c) || stack.some((s) => s.type === 'JSXAttribute' && nameOf(s.name) === 'className'))) find('cover', n, `The style "${c}" could lie over a question or the Stop button.`, c); break;
      }
      default:
    }
    stack.push(n); for (const [k, c] of kids(n)) visit(c, k); stack.pop(); if (scope) scopes.pop();
  };
  if (kind === 'tool') {
    // First who has power: names from other files that are not free, and what every part gets. Then everything built on them.
    const base = new Set<string>(); for (const s of root.body as Node[]) if (s.type === 'ImportDeclaration' && s.importKind !== 'type') { const from = resolveImport(file, (s.source as { value: string }).value), free = PURE[from]; for (const x of s.specifiers as Node[]) { const n = x.type === 'ImportSpecifier' ? nameOf(x.imported)! : '*'; if (x.importKind !== 'type' && from !== 'zod' && !(free === true || (free instanceof Set && free.has(n))) && !(areaOf(from) && /^(calculate|weatherText|parseFeed)$/.test(n))) base.add(nameOf(x.local)!); } }
    const fns = [...where].flatMap(([x, l]) => l.map((d) => d.at).filter((d) => d.type === 'FunctionDeclaration' || (d.type === 'VariableDeclarator' && isNode(d.init) && /Function/.test(d.init.type))).map((d) => [x, new Set(reads(d).map((w) => w.name as string)), /ModuleContext/.test(src(d).split('=>')[0]!.slice(0, 600))] as const));
    for (let more = true; more;) { more = false; for (const [x, r2, ctx] of fns) if (!strong.has(x) && (ctx || [...r2].some((w) => w !== x && (base.has(w) || strong.has(w))))) { strong.add(x); more = true; } }
  }
  visit(root, '');
  const any = /:\s*any\b|\bas any\b|<any\b/g; for (const m of code.matchAll(any)) out.finds.push({ id: 'form|any', why: 'It switches the type check off ("any").', at: m.index });
  for (const c of r.comments as { value: string; start: number }[]) if (/@ts-|eslint-disable|@vite|@jsx|^\/\s*</i.test(c.value)) out.finds.push({ id: `form|${c.value.trim()}`, why: 'It holds a comment that switches a check off.', at: c.start }); return out;
}
/** Style names that lift something out of the flow of the page. */
const coverers = (css: string): Set<string> => new Set([...css.matchAll(/([^{}]+)\{[^{}]*position:\s*(?:fixed|absolute)/g)].flatMap((m) => [...m[1]!.matchAll(/\.([\w-]+)/g)].map((x) => x[1]!)));

/** Styles that change how a page looks, but cannot hide something, lay it over something else or say other words. */
const STYLE = /^(margin|padding)(-(top|bottom|left|right|block|inline)(-(start|end))?)?$|^(gap|row-gap|column-gap|font-(size|weight|style|family|variant-numeric)|line-height|letter-spacing|color|background(-color)?|border(-(top|bottom|left|right))?(-(color|width|style))?|border-radius|width|height|(min|max)-(width|height)|display|flex(-(direction|wrap|grow|shrink|basis|flow))?|grid-(template-(columns|rows)|column|row|auto-flow|auto-rows|auto-columns)|align-(items|self|content)|justify-(content|items|self)|place-items|text-(align|transform|decoration|wrap|overflow)|white-space|overflow-wrap|word-break|vertical-align|list-style|opacity|transition|animation|accent-color|fill|stroke)$/;
function styleProblem(name: string, value: string, within: string): string | undefined {
  const v = value.toLowerCase(), few = Number(/^(0?\.\d+|\d+(?:\.\d+)?)(%?)$/.exec(v)?.[1] ?? 1) / (v.endsWith('%') ? 100 : 1); if (!STYLE.test(name)) return `The style "${name}" is not one I may use.`;
  if (/(^|[\s(,])-\s*[\d.]|calc|\b(none|hidden|transparent|contents)\b/.test(v) && !(v === 'none' && /^(border|list-style|text-|transition|animation)/.test(name))) return `The style "${name}: ${value}" could hide something or lie over something.`; if (name === 'opacity' && !/^(from|0%)$/.test(within) && few < 0.5) return 'The style "opacity" could hide something.'; if (name === 'font-size' && /^0?\.?[0-7]?(\.\d+)?px$|^0?\.[0-5]\d*r?em$|^0$/.test(v)) return 'The letters would be too small to read.'; return undefined;
}
/** A style file of one view may only reach that view. */
function lookCss(file: string, css: string): Problem[] {
  const name = file.split('/').at(-2)!, out: Problem[] = [], text = css.replace(/\/\*[^]*?\*\//g, ' '), bad = /@import|@layer|@property|@font-face|url\(|\\|!important|expression\(|z-index|position\s*:\s*(fixed|absolute)|<|javascript:/i.exec(text); if (bad) out.push({ file, text: `The style uses "${bad[0]}", which is not allowed.` });
  for (const m of text.matchAll(/([^{};]+)\{/g)) { const s = m[1]!.trim(); if (/^@media\b/.test(s)) continue; if (/^@keyframes\s/.test(s)) { if (!new RegExp(`^@keyframes v-${name}[\\w-]*$`).test(s)) out.push({ file, text: `The movement "${s}" must be called v-${name}.` }); continue; } if (/^(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*$/.test(s)) continue; if (/[~+&|]|:(has|is|where|not|host|root|before|after|first-line|first-letter|marker|placeholder)|::/.test(s)) { out.push({ file, text: `The style "${s.slice(0, 80)}" can reach beside this page or add words. Use only plain class and element names.` }); continue; } for (const one of s.split(',')) if (!new RegExp(`^\\.v-${name}(-[\\w-]+)?(?![\\w-])`).test(one.trim())) out.push({ file, text: `The style "${one.trim().slice(0, 80)}" reaches outside this page. It must start with .v-${name}.` }); }
  for (const m of text.matchAll(/([^{}]*)\{([^{}]*)\}/g)) for (const d of m[2]!.split(';')) { if (!d.trim()) continue; const i = d.indexOf(':'), p = i < 0 ? 'It is not a valid style.' : styleProblem(d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim(), m[1]!.trim()); if (p && !out.some((o) => o.text === p)) out.push({ file, text: p }); }
  if ((text.match(/\{/g) ?? []).length !== (text.match(/\}/g) ?? []).length) out.push({ file, text: 'The style has an open bracket.' }); return out;
}

export const LIMITS = { files: 8, lines: 400, letters: 30_000 };
/** Lines added and removed, and how many letters are really new. */
export function sizeOf(c: Change): { added: number; removed: number; letters: number } {
  let added = 0, removed = 0, letters = 0, gone = ''; const lines = (s: string) => s.split('\n').length - (s.endsWith('\n') ? 1 : 0);
  for (const b of diff(c.before ?? '', c.after ?? '')) { if (b.is === 'old') { removed += lines(b.text); gone += b.text; } else if (b.is === 'new') { added += lines(b.text); const flat = (s: string) => s.replace(/\n/g, ' '); letters += gone ? diff(flat(gone), flat(b.text)).filter((x) => x.is === 'new').reduce((n, x) => n + x.text.length, 0) : b.text.length; gone = ''; } else gone = ''; }
  return { added, removed, letters };
}
/** Everything that is wrong with a change, in plain words. An empty list means: nothing found. */
export async function lookAt(changes: Change[], css = '', most: typeof LIMITS = LIMITS): Promise<Problem[]> {
  const out: Problem[] = [], total = { lines: 0, letters: 0 }; if (!changes.length) return [{ file: '', text: 'Nothing was changed.' }]; if (changes.length > most.files) out.push({ file: '', text: `It changes ${changes.length} files. The most is ${most.files}: make a smaller change.` });
  for (const c of changes) {
    const file = c.path, bad = (text: string, line?: number) => { if (!out.some((p) => p.file === file && p.text === text && p.line === line)) out.push({ file, text, ...(line ? { line } : {}) }); };
    if (!changeable(file, c.before !== null)) { bad(file.startsWith('tests/') ? 'This is an existing test. Tests are never changed; new ones go to tests/improved.' : 'This file is protected. Jarvis may not change it.'); continue; }
    if (c.after === null) { bad('A file may not be removed.'); continue; } const now = c.after, was = c.before ?? '';
    const n = sizeOf(c); total.lines += n.added + n.removed; total.letters += n.letters; const hidden = (s: string) => s.replace(/\r\n/g, '\n').length - visible(s.replace(/\r\n/g, '\n')).length; if (hidden(now) > 0 || /\r(?!\n)|[\u2028\u2029\u3164\uffa0\u115f\u1160]/.test(now)) bad('It holds hidden characters.');
    if ((now.match(/\S{301,}/g) ?? []).some((w) => !was.includes(w))) bad('It holds a very long piece without spaces that nobody can read.'); const piece = c.before === null ? undefined : pieceProblem(file, was, now); if (piece) bad(piece);
    if (file.endsWith('.css')) { for (const p of lookCss(file, now)) bad(p.text); continue; }
    const a = await read(file, was, css), b = await read(file, now, css); if (b.errors.length) { bad(`It is not valid code: ${b.errors[0]}`); continue; }
    const left = new Map<string, number>(); for (const f of a.finds) left.set(f.id, (left.get(f.id) ?? 0) + 1); for (const f of b.finds) { const k = left.get(f.id) ?? 0; if (k > 0) left.set(f.id, k - 1); else if (!(f.id.startsWith('route|') && a.routes.has(f.id.slice(6)))) bad(f.why, b.lineAt(f.at)); }
    if (file.startsWith('web/')) for (const t of lookPage(file, a.root, b.root, b.covers)) bad(t);
    for (const [name, k] of a.stay) if ((b.stay.get(name) ?? 0) < k) bad(`It takes away "${name}", which protects something.`);
    for (const [name, t] of a.tools) { const u = b.tools.get(name); if (!u) bad(`The tool "${name}" is gone or has another name.`); else for (const f of FACETS) if (t.deep[f] !== u.deep[f]) bad(`It changes "${f}" of the tool "${name}". That decides what you are asked, so it must stay.`, b.lineAt(u.at)); }
    for (const [name, u] of b.tools) if (!a.tools.has(name) && !(/^risk: 0$/.test(u.facets.risk!) && /^kind: 'read'$/.test(u.facets.kind!))) bad(`The new tool "${name}" does more than look.`, b.lineAt(u.at));
  }
  if (total.lines > most.lines || total.letters > most.letters) out.push({ file: '', text: `It changes ${total.lines} lines and adds ${total.letters} letters. That is too much to read: at most ${most.lines} lines and ${most.letters} letters.` });
  return out;
}
