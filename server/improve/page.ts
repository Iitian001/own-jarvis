/**
 * A page of Jarvis runs right beside the button that says yes for the owner, with the same key. No list of bad names can make that safe.
 * So this works the other way round: it takes everything out of the old and the new file that only SHOWS something, and what is left must be the same.
 * What may be new is a small language without any power: text, plain elements, values, and calls that only work out another value.
 */
import { resolveImport, type Node } from './look.ts';

const set = (s: string): Set<string> => new Set(s.trim().split(/\s+/));
/** Methods that only give back a value, whatever they are called on. */
const METHODS = set(`map filter slice toSorted toReversed find findLast findIndex some every includes startsWith endsWith join at trim toLowerCase toUpperCase toFixed padStart padEnd localeCompare split concat flat flatMap reduce indexOf has repeat charAt replace replaceAll match test toString toLocaleString toLocaleDateString toLocaleTimeString toISOString getTime getHours getMinutes getDay getDate getMonth getFullYear
  floor ceil round min max abs trunc sign now isArray isFinite isInteger keys values entries`), CALLS = /^(map|filter|find|findLast|findIndex|some|every|flatMap|reduce)$/;
/** Names in an object that make the browser or React call something by itself, or take it for a part of the page. */
const KEYS = set('toString valueOf toJSON then __proto__ constructor $$typeof type ref props _store _owner get set');
const VALUES = set('String Number Boolean parseInt parseFloat isNaN isFinite'), MAKERS = set('Date Set Map'), GLOBAL = new Set([...VALUES, ...MAKERS, ...set('Math Object Array undefined NaN Infinity')]);
const TAGS = set('div span p b i em strong small ul ol li dl dt dd h3 h4 h5 section article aside footer table thead tbody tfoot tr td th caption figure figcaption pre code kbd time details summary hr br progress meter mark sub sup del ins abbr svg g path circle line rect polyline polygon ellipse text title'), LAYOUT = set('div span p ul ol li section article aside footer dl b i small');
const LOOKS = set('className title style key colSpan rowSpan scope lang dateTime value max min open viewBox d cx cy r rx ry x y x1 x2 y1 y2 points width height fill stroke strokeWidth strokeLinecap strokeLinejoin size weight placeholder rows label');
/** Parts that only show what they are given, and the pieces of them that are text. */
const SHOWS: Record<string, Set<string>> = { Page: set('title sub'), Empty: set('title act key'), Loading: set('what key'), Trouble: set('what why key'), Fold: set('title note key') };
const CLASSES = set('muted num row list group note bad ok dim one plain quiet-line sub empty tall'), STYLES = /^(gap|rowGap|columnGap|fontSize|fontWeight|fontStyle|fontVariantNumeric|lineHeight|letterSpacing|color|textAlign|textTransform|whiteSpace|overflowWrap|wordBreak|display|flex|flexDirection|flexWrap|flexGrow|alignItems|alignSelf|justifyContent|width|maxWidth|minWidth|height|maxHeight|minHeight|borderRadius|gridTemplateColumns|verticalAlign)$|^(margin|padding)(Top|Bottom|Left|Right|Block|Inline)?$/;
const LOCKED = set('button a summary option select'), SKIP = /^(type|start|end|range|parent|raw|loc|typeAnnotation|typeParameters|typeArguments|returnType|superTypeArguments|superTypeParameters|decorators|accessibility|readonly|definite|declare|implements|closingElement|importKind|exportKind|hashbang)$/;
const is = (x: unknown): x is Node => !!x && typeof x === 'object' && typeof (x as Node).type === 'string', arr = (x: unknown): Node[] => (Array.isArray(x) ? x.filter(is) : []);
const bare = (n: Node): Node => (/^(TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|ParenthesizedExpression|ChainExpression)$/.test(n.type) ? bare(n.expression as Node) : n), id = (n: unknown): string => (is(n) && (n.type === 'Identifier' || n.type === 'JSXIdentifier') ? (n.name as string) : '');
const attrs = (e: Node): Node[] => arr((e.openingElement as Node).attributes), tagOf = (e: Node): string => id((e.openingElement as Node).name), nameOf = (a: Node): string => id(a.name) || (is(a.name) && a.name.type === 'JSXNamespacedName' ? 'x:y' : '');
const under = (n: Node): Node[] => Object.entries(n).flatMap(([k, v]) => (k === 'parent' ? [] : Array.isArray(v) ? v.filter(is) : is(v) ? [v] : []));

/** One side: the old file or the new one. */
class Side {
  body: Node[]; imports = new Map<string, string>(); private bound = new Map<string, number>(); private helpers = new Set<string>(); private icons = new Set<string>(); private shows = new Set<string>(); private covers: Set<string>; private own: string; private known: Set<string>; private pures = new Map<Node, boolean>();
  /** Names that something with power depends on. Their value may not change. */
  forced = new Set<string>(); mentioned = new Set<string>();
  constructor(program: Node, file: string, covers: Set<string>, known: Set<string>) {
    this.body = arr(program.body); this.covers = covers; this.known = known; this.own = `v-${file.split('/').at(-2)}`; const all = (n: Node): void => { this.bind(n); for (const x of under(n)) all(x); }; all(program);
    for (const s of this.body) if (s.type === 'ImportDeclaration') this.take(s, resolveImport(file, (s.source as { value: string }).value));
    // A small function that only works something out may be called by others like it. It never can call itself.
    const see = (n: Node): boolean => { let more = false; const name = id(n.id), f = n.type === 'FunctionDeclaration' ? n : n.type === 'VariableDeclarator' && is(n.init) ? bare(n.init) : undefined; if (f && name && !this.helpers.has(name) && this.bound.get(name) === 1 && this.arrow(f)) { this.helpers.add(name); more = true; } for (const x of under(n)) more = see(x) || more; return more; };
    do this.pures.clear(); while (see(program)); this.pures.clear();
  }
  private take(s: Node, from: string): void {
    if (!arr(s.specifiers).length) this.imports.set(`load ${from}`, `load ${from}`);
    for (const x of arr(s.specifiers)) {
      if (s.importKind === 'type' || x.importKind === 'type') continue; const n = x.type === 'ImportSpecifier' ? id(x.imported) : x.type === 'ImportDefaultSpecifier' ? 'default' : '*', l = id(x.local); this.imports.set(l, `${from}|${n}`); if (n !== l || this.bound.get(l) !== 1) continue;
      if (from === 'web/src/lib/format.ts') this.helpers.add(l); else if (from === '@phosphor-icons/react' && /^[A-Z]/.test(l)) this.icons.add(l); else if (from === 'web/src/parts/ui.tsx' && Object.hasOwn(SHOWS, l)) this.shows.add(l);
    }
  }
  private pattern(p: unknown): void { if (!is(p)) return; if (p.type === 'Identifier') this.bound.set(p.name as string, (this.bound.get(p.name as string) ?? 0) + 1); else if (p.type === 'ObjectPattern') for (const x of arr(p.properties)) this.pattern(x.type === 'RestElement' ? x.argument : x.value); else if (p.type === 'ArrayPattern') for (const x of arr(p.elements)) this.pattern(x); else if (p.type === 'AssignmentPattern') this.pattern(p.left); else if (p.type === 'RestElement') this.pattern(p.argument); }
  private bind(n: Node): void { if (n.type === 'VariableDeclarator' || /^(Class|TSEnum)/.test(n.type)) this.pattern(n.id); else if (/^(Function(Declaration|Expression)|ArrowFunctionExpression)$/.test(n.type)) { this.pattern(n.id); for (const p of arr(n.params)) this.pattern(p); } else if (n.type === 'CatchClause') this.pattern(n.param); else if (/^Import(Default|Namespace)?Specifier$/.test(n.type)) this.pattern(n.local); else if (n.type === 'AssignmentExpression') this.pattern(n.left); else if (n.type === 'UpdateExpression') this.pattern(n.argument); }

  /* ---------- the language without power ---------- */
  private pure(x: unknown): boolean { if (!is(x)) return false; const n = bare(x), k = this.pures.get(n); if (k !== undefined) return k; const r = this.isPure(n); this.pures.set(n, r); return r; }
  private free(n: string): boolean { return GLOBAL.has(n) && !this.bound.has(n); }
  private isPure(n: Node): boolean {
    switch (n.type) {
      case 'Literal': case 'JSXText': case 'JSXEmptyExpression': return true; case 'Identifier': return this.bound.has(n.name as string) || GLOBAL.has(n.name as string);
      case 'TemplateLiteral': return arr(n.expressions).every((e) => this.pure(e)); case 'MemberExpression': return n.computed ? this.pure(n.object) && this.pure(n.property) : id(n.property) !== '' && this.pure(n.object);
      case 'UnaryExpression': return n.operator !== 'delete' && this.pure(n.argument); case 'BinaryExpression': case 'LogicalExpression': return this.pure(n.left) && this.pure(n.right); case 'ConditionalExpression': return this.pure(n.test) && this.pure(n.consequent) && this.pure(n.alternate);
      case 'ArrayExpression': return (n.elements as unknown[]).every((e) => this.pure(is(e) && e.type === 'SpreadElement' ? e.argument : e)); case 'ObjectExpression': return arr(n.properties).every((p) => p.type === 'Property' && p.kind === 'init' && !p.method && !p.computed && !KEYS.has(id(p.key) || String((p.key as Node).value)) && this.pure(p.value));
      case 'NewExpression': return MAKERS.has(id(n.callee)) && this.free(id(n.callee)) && arr(n.arguments).every((a) => this.pure(a)); case 'CallExpression': return this.call(n);
      case 'JSXElement': return this.show(n); case 'JSXFragment': return arr(n.children).every((c) => this.pure(c)); case 'JSXExpressionContainer': return this.pure(n.expression); default: return false;
    }
  }
  /** An array that was made right here, so sorting it in place changes nothing else. */
  private fresh(n: Node): boolean { const b = bare(n), c = b.type === 'CallExpression' ? bare(b.callee as Node) : undefined; return b.type === 'ArrayExpression' || (!!c && c.type === 'MemberExpression' && !c.computed && /^(map|filter|slice|concat|flat|flatMap|toSorted|toReversed)$/.test(id(c.property))); }
  /** A method that calls what it gets may only get a small function written right there, or a helper that is just as harmless. Anything else could be a function with power. */
  private callback(a: Node): boolean { const n = bare(a); return (n.type === 'ArrowFunctionExpression' && this.arrow(n)) || (n.type === 'Identifier' && this.helpers.has(n.name as string)); }
  /** Surely a text: "replace" and "match" do other things on other objects (location.replace opens a page). */
  private text(x: unknown): boolean { if (!is(x)) return false; const n = bare(x); if (n.type === 'TemplateLiteral' || (n.type === 'Literal' && typeof n.value === 'string')) return true; if (n.type !== 'CallExpression') return false; const c = bare(n.callee as Node); return (id(c) === 'String' && this.free('String')) || (c.type === 'MemberExpression' && !c.computed && /^(toFixed|toLowerCase|toUpperCase|trim|join|padStart|padEnd|charAt|repeat|replace|replaceAll|toLocale\w*String|toISOString)$/.test(id(c.property))); }
  private call(n: Node): boolean {
    const c = bare(n.callee as Node), args = arr(n.arguments), each = args.every((a) => this.pure(a.type === 'SpreadElement' ? a.argument : a)); if (c.type === 'Identifier') { const k = c.name as string; return (this.helpers.has(k) || (VALUES.has(k) && this.free(k))) && each; } if (c.type !== 'MemberExpression' || c.computed) return false;
    const m = id(c.property), first = args[0]; if (m === 'from') return id(c.object) === 'Array' && this.free('Array') && this.pure(first) && args.slice(1).every((a) => this.callback(a)); if (!this.pure(c.object)) return false;
    if (m === 'sort') return this.fresh(c.object as Node) && args.every((a) => this.callback(a)); if (!METHODS.has(m)) return false; if (/^(repeat|padStart|padEnd)$/.test(m) && !(first && bare(first).type === 'Literal' && Number(bare(first).value) <= 100)) return false; if (/^(replace|replaceAll|match)$/.test(m)) return this.text(c.object) && !!first && bare(first).type === 'Literal' && args.slice(1).every((a) => this.text(a) || this.callback(a));
    if (CALLS.test(m)) return !!first && this.callback(first) && args.slice(1).every((a) => this.pure(a)); return m === 'toSorted' ? args.every((a) => this.callback(a)) : each;
  }
  /** A small function that only works something out. */
  private arrow(f: Node): boolean {
    if (!/^(ArrowFunctionExpression|FunctionDeclaration)$/.test(f.type) || f.async || f.generator || !is(f.body) || !arr(f.params).every((p) => this.param(p))) return false; return f.body.type === 'BlockStatement' ? this.step(f.body) : this.pure(f.body);
  }
  private step(s: Node): boolean {
    if (s.type === 'ReturnStatement') return s.argument === null || this.pure(s.argument); if (s.type === 'IfStatement') return this.pure(s.test) && this.step(s.consequent as Node) && (s.alternate === null || this.step(s.alternate as Node)); if (s.type === 'BlockStatement') return arr(s.body).every((x) => this.step(x));
    return s.type === 'VariableDeclaration' && s.kind === 'const' && arr(s.declarations).every((d) => this.param(d.id) && is(d.init) && (this.pure(d.init) || this.arrow(bare(d.init))));
  }
  /** A new name must not lie over one that has a meaning here. */
  private param(p: unknown): boolean { if (!is(p)) return true; if (p.type === 'Identifier') return !GLOBAL.has(p.name as string) && !this.imports.has(p.name as string); if (p.type === 'ObjectPattern') return arr(p.properties).every((x) => (x.type === 'RestElement' ? this.param(x.argument) : !x.computed && this.param(x.value))); if (p.type === 'ArrayPattern') return arr(p.elements).every((x) => this.param(x)); if (p.type === 'AssignmentPattern') return this.param(p.left) && this.pure(p.right); return p.type === 'RestElement' && this.param(p.argument); }
  private show(e: Node): boolean {
    const t = tagOf(e), a = attrs(e), given = (x: Node) => !is(x.value) || this.pure(x.value); if (!t || !arr(e.children).every((c) => c.type !== 'JSXSpreadChild' && this.pure(c)) || a.some((x) => x.type !== 'JSXAttribute')) return false;
    if (TAGS.has(t) || this.icons.has(t)) return a.every((x) => this.look(x)); if (this.shows.has(t)) return a.every((x) => SHOWS[t]!.has(nameOf(x)) && given(x)); return /^[A-Z]/.test(t) && this.helpers.has(t) && a.every((x) => given(x) && !/^(ref|children)$/.test(nameOf(x)));
  }
  /** An attribute that only says how something looks or reads. */
  private look(a: Node): boolean {
    const n = nameOf(a), v = is(a.value) ? (a.value.type === 'JSXExpressionContainer' ? bare(a.value.expression as Node) : a.value) : undefined; if (!(LOOKS.has(n) || /^aria-[a-z]+$/.test(n) || n === 'role')) return false; if (!v) return true; if (!this.pure(v)) return false;
    if (n === 'role') return v.type === 'Literal' && /^(status|img|list|listitem|note|presentation|none|group|table|row|cell)$/.test(String(v.value)); if (n === 'className') return this.classes(v); if (n === 'style') return v.type === 'ObjectExpression' && arr(v.properties).every((p) => STYLES.test(id(p.key)) && this.size(p.value as Node));
    return !/url\s*\(|javascript:/i.test(texts(v).join(' '));
  }
  private size(x: Node): boolean { const v = bare(x); if (v.type === 'ConditionalExpression') return this.pure(v.test) && this.size(v.consequent as Node) && this.size(v.alternate as Node); return v.type === 'Literal' && (typeof v.value === 'number' ? v.value >= 0 && v.value <= 1000 : typeof v.value === 'string' && v.value.length < 80 && !/-\d|-\.|url|calc|expression|\\/i.test(v.value)); }
  /** Only fixed class names, and only ones that lie in the flow of the page. */
  private classes(x: Node): boolean { const v = bare(x); if (v.type === 'ConditionalExpression') return this.pure(v.test) && this.classes(v.consequent as Node) && this.classes(v.alternate as Node); if (v.type === 'BinaryExpression') return v.operator === '+' && this.classes(v.left as Node) && this.classes(v.right as Node) && this.names(joined(v)); return v.type === 'Literal' && typeof v.value === 'string' && this.names(v.value); }
  private names(s: string): boolean { return s.split(/\s+/).filter(Boolean).every((c) => !this.covers.has(c) && (CLASSES.has(c) || c === this.own || c.startsWith(`${this.own}-`) || this.known.has(c))); }

  /* ---------- what is left when everything that only shows is taken out ---------- */
  /** The left-over of every declaration of the file. Nothing left = it only shows or works something out. */
  rest(): { name: string; left: string }[] {
    this.mentioned.clear(); const out: { name: string; left: string }[] = [];
    for (const s of this.body) {
      if (s.type === 'ImportDeclaration') continue; const x = s.type === 'ExportNamedDeclaration' && is(s.declaration) ? s.declaration : s, sent = x !== s ? 'export ' : ''; if (/^TS(Interface|TypeAlias)Declaration$/.test(x.type) || (s.type === 'ExportNamedDeclaration' && s.exportKind === 'type')) continue;
      const put = (name: string, l: string) => { if (l) out.push({ name, left: sent + l }); };
      if (x.type === 'VariableDeclaration') for (const d of arr(x.declarations)) put(id(d.id) || '?', this.declarator(d, x.kind as string, true)); else put(id(x.id) || 'The end of the file', x.type === 'FunctionDeclaration' && this.same(id(x.id)) && this.arrow(x) ? '' : this.left(x, false));
    } return out;
  }
  /** One name, one meaning, and nothing with power depends on it. */
  private same(n: string): boolean { return !!n && this.bound.get(n) === 1 && !this.forced.has(n); }
  private declarator(d: Node, kind: string, top: boolean): string {
    const n = id(d.id), i = is(d.init) ? bare(d.init) : undefined; if (kind === 'const' && i && this.same(n) && (this.pure(i) || this.arrow(i) || (!top && this.reads(i)))) return '';
    if (n) this.mentioned.add(n); const comp = top && /^[A-Z]/.test(n) && i?.type === 'ArrowFunctionExpression'; return `${kind} ${this.left(d.id as Node, false)}=${i ? (comp ? this.func(i, true) : this.left(i, false)) : ''}`;
  }
  /** useStore((s) => something): reads what the page knows already. */
  private reads(n: Node): boolean { const a = arr(n.arguments)[0]; return n.type === 'CallExpression' && id(n.callee) === 'useStore' && this.imports.get('useStore') === 'web/src/lib/store.ts|useStore' && this.bound.get('useStore') === 1 && arr(n.arguments).length === 1 && bare(a!).type === 'ArrowFunctionExpression' && this.arrow(bare(a!)); }
  private func(f: Node, comp: boolean): string { const b = f.body as Node; return `${f.async ? 'async ' : ''}fn(${arr(f.params).map((p) => this.left(p, false)).join(',')})${b.type === 'BlockStatement' ? this.left(b, comp) : comp ? this.render(b, false) : this.left(b, false)}`; }
  /** comp: directly in a part of the page, where "return" says what is shown. */
  private left(n: Node, comp: boolean): string {
    switch (n.type) {
      case 'TSAsExpression': case 'TSSatisfiesExpression': case 'TSNonNullExpression': case 'ParenthesizedExpression': return this.left(n.expression as Node, comp); case 'TSInterfaceDeclaration': case 'TSTypeAliasDeclaration': case 'EmptyStatement': return '';
      case 'Identifier': case 'JSXIdentifier': this.mentioned.add(n.name as string); return `$${n.name as string}`; case 'Literal': return n.value === null || typeof n.value === 'object' ? String(n.raw) : JSON.stringify(n.value) ?? String(n.raw);
      case 'MemberExpression': return `${this.left(n.object as Node, false)}${n.optional ? '?' : ''}.${n.computed ? `[${this.left(n.property as Node, false)}]` : id(n.property) || '#'}`; case 'Property': return `${n.kind as string}${n.method ? 'M' : ''} ${n.computed ? `[${this.left(n.key as Node, false)}]` : id(n.key) || this.left(n.key as Node, false)}:${this.left(n.value as Node, false)}`;
      case 'FunctionDeclaration': if (id(n.id)) this.mentioned.add(id(n.id)); return `${id(n.id)} ${n.generator ? '*' : ''}${this.func(n, /^[A-Z]/.test(id(n.id)))}`; case 'ArrowFunctionExpression': case 'FunctionExpression': return `${n.generator ? '*' : ''}${n.type === 'FunctionExpression' ? 'f' : ''}${this.func(n, false)}`;
      case 'BlockStatement': return `{${arr(n.body).map((s) => this.left(s, comp)).filter(Boolean).join(';')}}`; case 'VariableDeclaration': return arr(n.declarations).map((d) => this.declarator(d, n.kind as string, false)).filter(Boolean).join(';');
      case 'ReturnStatement': return `return ${is(n.argument) ? (comp ? this.render(n.argument, false) : this.left(n.argument, false)) : '-'}`; case 'IfStatement': return `if(${this.left(n.test as Node, false)})${this.left(n.consequent as Node, comp)}${is(n.alternate) ? `else ${this.left(n.alternate, comp)}` : ''}`;
      case 'CallExpression': { const c = bare(n.callee as Node); if (c.type === 'MemberExpression' && !c.computed && this.order(n)) return this.left(c.object as Node, false); return `${n.optional ? '?' : ''}${this.left(c, false)}(${arr(n.arguments).map((a) => this.left(a, false)).join(',')})`; }
      case 'JSXElement': case 'JSXFragment': return `<<${this.render(n, false)}>>`; case 'TemplateLiteral': return `\`${(n.quasis as { value: { raw: string } }[]).map((q) => q.value.raw).join('${}')}\`(${arr(n.expressions).map((e) => this.left(e, false)).join(',')})`;
      default: return `${n.type}(${Object.entries(n).filter(([k, v]) => !SKIP.test(k) && v !== null && v !== undefined && v !== false).map(([k, v]) => `${k}:${Array.isArray(v) ? `[${v.map((x) => (is(x) ? this.left(x, comp) : '')).join(',')}]` : is(v) ? this.left(v, comp) : JSON.stringify(v)}`).join(',')})`;
    }
  }
  /** Sorting a list another way is only another order. */
  private order(n: Node): boolean { const c = bare(n.callee as Node), m = id(c.property); return (m === 'toSorted' || m === 'toReversed' || (m === 'sort' && this.fresh(c.object as Node))) && arr(n.arguments).every((a) => bare(a).type === 'ArrowFunctionExpression' && this.arrow(bare(a))); }
  private render(x: Node, locked: boolean): string {
    const n = bare(x); if (!locked && this.pure(n)) return '';
    if (n.type === 'ConditionalExpression') return `(${this.left(n.test as Node, false)}?${this.render(n.consequent as Node, locked)}:${this.render(n.alternate as Node, locked)})`; if (n.type === 'LogicalExpression' && n.operator === '&&') return `(${this.left(n.left as Node, false)}&&${this.render(n.right as Node, locked)})`;
    if (n.type === 'JSXElement') return this.element(n, locked).join('+'); if (n.type === 'JSXFragment') return this.kids(n, locked).join('+');
    if (n.type === 'CallExpression') { const c = bare(n.callee as Node), l = arr(n.arguments), g = l[0] && bare(l[0]); if (c.type === 'MemberExpression' && !c.computed && id(c.property) === 'map' && l.length === 1 && g?.type === 'ArrowFunctionExpression' && !g.async) { const b = g.body as Node; return `${this.left(c.object as Node, false)}.map(${arr(g.params).map((p) => this.left(p, false)).join(',')}=>${b.type === 'BlockStatement' ? this.left(b, !locked) : this.render(b, locked)})`; } }
    return this.left(n, false);
  }
  private kids(e: Node, locked: boolean): string[] { const out = arr(e.children).flatMap((c): string[] => (c.type === 'JSXText' ? (locked && String(c.value).trim() ? [JSON.stringify(String(c.value).replace(/\s+/g, ' ').trim())] : []) : c.type === 'JSXElement' ? this.element(c, locked) : c.type === 'JSXFragment' ? this.kids(c, locked) : c.type === 'JSXExpressionContainer' ? (is(c.expression) && c.expression.type !== 'JSXEmptyExpression' ? [this.render(c.expression, locked)] : []) : [this.left(c, false)])).filter(Boolean); return locked ? out : out.sort(); }
  /** A button keeps its words: they say what it does. */
  private element(e: Node, was: boolean): string[] {
    if (!was && this.pure(e)) return []; const t = tagOf(e), all = attrs(e), locked = was || LOCKED.has(t) || !(/^[a-z]/.test(t) || this.shows.has(t)) || all.some((a) => a.type !== 'JSXAttribute' || /^on(Click|Mouse|Pointer|Touch|Drag|Double)/.test(nameOf(a)));
    const a = all.flatMap((x): string[] => { if (x.type !== 'JSXAttribute') return [this.left(x, false)]; const n = nameOf(x), text = this.shows.has(t) ? SHOWS[t]!.has(n) && (!is(x.value) || this.pure(x.value)) : this.look(x) && !(/^(input|textarea)$/.test(t) && /^(value|max|min|title)$/.test(n)); return !locked && text ? [] : [`${n}=${is(x.value) ? this.left(x.value.type === 'JSXExpressionContainer' ? (x.value.expression as Node) : x.value, false) : ''}`]; }).sort();
    const k = this.kids(e, locked); return !locked && LAYOUT.has(t) && !a.length ? k : [`<${/^[a-z]/.test(t) ? t : this.left((e.openingElement as Node).name as Node, false)} ${a.join(' ')}>${k.join('+')}</>`];
  }
}
function joined(n: Node): string { const b = bare(n); return b.type === 'BinaryExpression' ? joined(b.left as Node) + joined(b.right as Node) : b.type === 'Literal' ? String(b.value) : ' '; }
function texts(n: unknown): string[] { if (!is(n)) return []; if (n.type === 'Literal') return [String(n.value)]; if (n.type === 'TemplateElement') return [(n.value as { cooked: string }).cooked]; return under(n).flatMap(texts); }

/** What a page may newly take from other files. */
function allowed(file: string, local: string, from: string): boolean {
  const [f, n] = from.split('|') as [string, string | undefined]; if (n === undefined) return f === `load ${file.replace(/[^/]+$/, '')}${file.split('/').at(-2)}.css` && file.includes('/views/'); if (n !== local) return false;
  return f === 'web/src/lib/format.ts' || (f === '@phosphor-icons/react' && /^[A-Z]/.test(n)) || (f === 'web/src/parts/ui.tsx' && Object.hasOwn(SHOWS, n)) || (f === 'web/src/lib/store.ts' && n === 'useStore') || (f === 'react' && n === 'Fragment');
}
const RULE = 'A page may only change in what it shows and how it looks. Its buttons, boxes, what it asks Jarvis for and what it does by itself must stay the same';

/** Everything in a changed page that is more than showing. Empty = nothing. covers: style names that lie over the page. */
export function lookPage(file: string, was: Node, now: Node, covers: Set<string>): string[] {
  const known = new Set<string>(), classes = (n: Node): void => { if (n.type === 'JSXAttribute' && nameOf(n) === 'className') for (const t of texts(n.value)) for (const c of t.split(/\s+/)) if (c) known.add(c); for (const x of under(n)) classes(x); }; classes(was);
  const a = new Side(was, file, covers, known), b = new Side(now, file, covers, known), out: string[] = [];
  for (const [l, from] of b.imports) if (a.imports.get(l) !== from && !allowed(file, l, from)) out.push(`It uses "${l}" from ${from.split('|')[0]!.replace('load ', '')}. A page may not take new things from there.`);
  // A name that something with power depends on, on either side, keeps its value on both sides.
  let x = a.rest(), y = b.rest(); for (;;) { const more = [...a.mentioned, ...b.mentioned].filter((n) => !a.forced.has(n)); if (!more.length) break; for (const n of more) { a.forced.add(n); b.forced.add(n); } x = a.rest(); y = b.rest(); }
  for (const n of a.forced) if (a.imports.get(n) !== b.imports.get(n)) out.push(`"${n}" means something else now. ${RULE}.`);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const o = x[i], m = y[i]; if (o && m && o.left === m.left) continue; if (m && !x.some((q) => q.name === m.name)) { out.push(`"${m.name}" does more than show something. ${RULE}.`); break; } if (o && !y.some((q) => q.name === o.name)) { out.push(`"${o.name}" is gone. ${RULE}.`); break; }
    const p = (o?.left ?? ''), q = y.find((k) => k.name === o?.name)?.left ?? m?.left ?? ''; let k = 0; while (k < q.length && q[k] === p[k]) k++; out.push(`${o?.name ?? m!.name}: ${RULE}. Different from here: ${q.slice(Math.max(0, k - 40), k + 100).trim() || 'the end'}`); break;
  }
  return out;
}
