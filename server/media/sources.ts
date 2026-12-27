/**
 * Free sources that need no key: Wikimedia Commons, the picture library of NASA, Openverse. Only search words go there.
 * Everything that comes back (titles, names, descriptions) is data: it chooses a file and stands in the list of sources, and never reaches a model.
 */
import { getJson } from '../tools/net.ts';
import { DOOM } from './words.ts';

export type Kind = 'picture' | 'video';
export type Item = { kind: Kind; title: string; author: string; licence: string; licenceUrl?: string; /** the page about this file */ page: string; from: string; /** addresses of the file, best first */ urls: string[]; thumb?: string; width: number; height: number; seconds?: number; bytes?: number; /** words to compare with */ text: string; /** picked out as good by the people there */ plus: number };
type Ask = { signal: AbortSignal };

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" };
/** One plain line without tags, control signs or signs that turn the direction of writing. */
export const plain = (v: unknown, max = 200): string => String(v ?? '').slice(0, 20_000).replace(/<[^<>]*>/g, ' ').replace(/&#(\d{1,6});/g, (_, n: string) => { try { return String.fromCodePoint(Number(n)); } catch { return ' '; } }).replace(/&(amp|lt|gt|quot|nbsp|apos);/g, (_, n: string) => NAMED[n]!).replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : typeof v === 'string' && Number(v) > 0 ? Number(v) : 0), web = (v: unknown): string | undefined => { if (typeof v !== 'string' || v.length > 2000) return undefined; try { const u = new URL(v.startsWith('//') ? `https:${v}` : v); if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined; u.protocol = 'https:'; if (u.hostname === 'upload.wikimedia.org') u.search = ''; return u.href; } catch { return undefined; } };
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[]) : []), obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

const WHO = { 'user-agent': 'JarvisPersonal/0.1 (personal assistant, one user)' };
/** These services sometimes say "not so fast". Then once more after the time they ask for, if that is short. */
async function ask<T>(url: string, o: Ask): Promise<T> {
  for (let n = 0; ; n++) try { return await getJson<T>(url, { signal: o.signal, keepMs: 600_000, headers: WHO }); } catch (e) { if (n >= 2 || o.signal.aborted || !/answered (429|503)/.test(String(e))) throw e; await new Promise((r) => { const t = setTimeout(r, 1500 * (n + 1)); o.signal.addEventListener('abort', () => { clearTimeout(t); r(0); }, { once: true }); }); }
}
/** Free to keep and use when the author is named. "Non-commercial" and "no changes" are left out: a poster is a change. */
const FREE = /^(cc0|cc[ -]by(?:[ -]sa)?(?:[ -]\d.*)?$|cc[ -]zero|public domain|pd\b|no restrictions)/i;

/** `q`: search words, or "Category:Lightning at night" for what people there sorted into that drawer. Drawers also open while their search is too busy, and that is often. */
export async function commons(q: string, kind: Kind, o: Ask): Promise<Item[]> {
  const video = kind === 'video', p = video ? 'vi' : 'ii', want = 'LicenseShortName|LicenseUrl|Artist|Categories|Restrictions|Assessments|ObjectName|ImageDescription';
  const drawer = q.startsWith('Category:'), from = 'ABCDEFGHIKLMNPRSTVW'[Math.floor(Math.random() * 19)]!;
  const u = (start?: string): string => `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...(drawer ? { generator: 'categorymembers', gcmtitle: q, gcmtype: 'file', gcmlimit: '50', ...(start ? { gcmstartsortkeyprefix: start } : {}) } : { generator: 'search', gsrnamespace: '6', gsrlimit: '40', gsrsearch: `${q} filetype:${video ? 'video' : 'bitmap'}` }), prop: video ? 'videoinfo' : 'imageinfo', [`${p}prop`]: `url|size|mime|extmetadata${video ? '|derivatives' : ''}`, [`${p}urlwidth`]: '1920', [`${p}extmetadatafilter`]: want, [`${p}extmetadatalanguage`]: 'en' })}`;
  let d = await ask<unknown>(u(drawer && !video ? from : undefined), o); if (drawer && !video && list(obj(obj(d).query).pages).length < 25) d = await ask<unknown>(u(), o); if (obj(d).error) throw new Error(`Wikimedia Commons: ${plain(obj(obj(d).error).code, 60)}`);
  return list(obj(obj(d).query).pages).sort((a, b) => num(a.index) - num(b.index)).flatMap((g): Item[] => {
    const i = list(g.videoinfo ?? g.imageinfo)[0], url = web(i?.url), page = web(i?.descriptionurl); if (!i || !url || !page) return []; const m = obj(i.extmetadata), v = (k: string, n?: number): string => plain(obj(m[k]).value, n), licence = v('LicenseShortName'), mime = String(i.mime), width = num(i.width), height = num(i.height), bytes = num(i.size), seconds = num(i.duration);
    if (!FREE.test(licence) || /trademark|personality|insignia/i.test(v('Restrictions'))) return []; let urls: string[];
    if (video) {
      // Windows plays WebM and MP4, not Ogg. The original when it is small enough, otherwise the best smaller copy that Commons made.
      const size = (x: Record<string, unknown>): number => (num(x.bandwidth) * seconds) / 8, small = list(i.derivatives).filter((x) => /^video\/(webm|mp4)/.test(String(x.type)) && num(x.height) <= 1080 && num(x.height) >= 360 && x.transcodekey && size(x) < 90e6).sort((a, b) => num(b.height) - num(a.height)).flatMap((x) => web(x.src) ?? []);
      urls = [...(/^video\/(webm|mp4)$/.test(mime) && bytes < 70e6 ? [url] : []), ...small];
    } else { if (!/^image\/(jpeg|png|webp)$/.test(mime)) return []; const thumb = web(i.thumburl); urls = thumb && thumb !== url ? [thumb, url] : [url]; /* 1920 wide: what they ask programs to take, and originals are often refused */ }
    if (!urls.length) return []; const good = v('Assessments', 300), title = plain(String(g.title).replace(/^File:/, '').replace(/\.\w{2,5}$/, '').replace(/_/g, ' ')); const thumb = video ? (/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/\w\/\w\w\/[^/]+$/.test(url) ? `${url.replace('/commons/', '/commons/thumb/')}/330px--${url.split('/').at(-1)!}.jpg` : undefined) : web(i.thumburl)?.replace(/\/\d+px-/, '/330px-');
    return [{ kind, title, author: v('Artist', 120) || 'not named', licence, ...(web(obj(m.LicenseUrl).value) ? { licenceUrl: web(obj(m.LicenseUrl).value) } : {}), page, from: 'Wikimedia Commons', urls, ...(thumb ? { thumb } : {}), width, height, ...(seconds ? { seconds } : {}), ...(bytes ? { bytes } : {}), text: `${v('ObjectName')} ${v('ImageDescription', 600)} ${v('Categories', 1500)}`, plus: /featured|potd/i.test(good) ? 5 : /quality|valued/i.test(good) ? 4 : 0 }];
  });
}
export async function nasa(q: string, kind: Kind, o: Ask): Promise<Item[]> {
  const d = await ask<unknown>(`https://images-api.nasa.gov/search?${new URLSearchParams({ q, media_type: kind === 'video' ? 'video' : 'image', page_size: '40' })}`, o);
  return list(obj(obj(d).collection).items).flatMap((i): Item[] => {
    const x = list(i.data)[0], id = String(x?.nasa_id ?? ''); if (!x || !id || id.length > 200) return []; const about = plain(x.description, 1200); if (/copyright|\u00a9|all rights|courtesy of|getty|shutterstock/i.test(`${about} ${plain(x.secondary_creator)} ${plain(x.photographer)}`)) return [];
    const thumb = list(i.links).map((l) => web(l.href)).find((l) => l && /\.jpe?g$/i.test(l));
    return [{ kind, title: plain(x.title), author: plain(x.photographer ?? x.secondary_creator, 120) || `NASA ${plain(x.center, 20)}`.trim(), licence: 'NASA material, free to use (name NASA as the source)', licenceUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', page: `https://images.nasa.gov/details/${encodeURIComponent(id)}`, from: 'NASA', urls: [], ...(thumb ? { thumb } : {}), width: 0, height: 0, text: `${about} ${Array.isArray(x.keywords) ? x.keywords.map((k) => plain(k, 60)).join(' ') : ''}`, plus: 0 }];
  });
}
/** NASA lists the files of one entry separately, so it is asked only for the ones that are taken. */
export async function nasaFiles(it: Item, o: Ask): Promise<string[]> {
  const d = await ask<unknown>(`https://images-api.nasa.gov/asset/${it.page.split('/').at(-1)!}`, o), all = list(obj(obj(d).collection).items).flatMap((x) => web(x.href) ?? []);
  return (it.kind === 'video' ? ['~large.mp4', '~medium.mp4', '~orig.mp4', '~small.mp4'] : ['~large.jpg', '~orig.jpg', '~medium.jpg', '~orig.png']).flatMap((e) => all.find((u) => u.toLowerCase().endsWith(e)) ?? []);
}
/** Some of them name the size of the original, but give a smaller copy. */
const sized = (url: string, w: number, h: number): { width: number; height: number } => { const m = /\/(\d{3,4})w\/|editor_(\d{3,4})\//.exec(url), max = Number(m?.[1] ?? m?.[2] ?? 0); return max && w > max ? { width: max, height: Math.round((h * max) / w) } : { width: w, height: h }; };
export async function openverse(q: string, kind: Kind, o: Ask): Promise<Item[]> {
  if (kind === 'video') return []; const d = await ask<unknown>(`https://api.openverse.org/v1/images/?${new URLSearchParams({ q, page_size: '20', license: 'cc0,pdm,by,by-sa', category: 'photograph', size: 'large', mature: 'false' })}`, o);
  return list(obj(d).results).flatMap((x): Item[] => {
    const url = web(x.url), page = web(x.foreign_landing_url), l = String(x.license); if (!url || !page || x.mature === true || !/^(cc0|pdm|by|by-sa)$/.test(l) || /wikimedia|rawpixel/.test(`${String(x.source)} ${url}`) /* rawpixel gives only small copies with its name printed over them */) return []; const lu = web(x.license_url), thumb = web(x.thumbnail);
    return [{ kind, title: plain(x.title) || 'Picture', author: plain(x.creator, 120) || 'not named', licence: l === 'pdm' ? 'Public domain' : l === 'cc0' ? 'CC0' : `CC ${l.toUpperCase()} ${plain(x.license_version, 5)}`, ...(lu ? { licenceUrl: lu } : {}), page, from: `Openverse (${plain(x.source, 30)})`, urls: [url], ...(thumb ? { thumb } : {}), ...sized(url, num(x.width), num(x.height)), text: list(x.tags).map((t) => plain(t.name, 40)).join(' '), plus: 0 }];
  });
}

/* ---------- what fits ---------- */
/** Things that are not a clean picture or clip of the thing itself. Allowed only when the owner asks for them. */
const NOT = ['logos?', 'films?|movies?|cinema|trailers?|actors?|actress|premiere|cosplay\\w*|comic ?con|marvel|avengers|video ?games?|characters?|superhero\\w*', 'posters?', 'maps?|diagrams?|charts?|graphs?|infographics?|schematic|signs?|billboards?|coat of arms|flags?|icons?|screenshots?|stamps?|banknotes?', 'books?|page \\d+|scan(?:ned)?|manuscripts?|newspapers?|engravings?|lithographs?|sketch(?:es)?', 'drawings?|illustrations?|paintings?|cartoons?|clip ?art|artwork|3d|renders?|ai.generated|collages?|woodcuts?|etchings?|frescos?|icon', 'portraits?|selfies?', 'whats ?up|interviews?|briefings?|press materials|this week|sciencecasts?|episodes?|podcasts?|prendre|geschichte|translation|animations?|101|ratings?|cctv|eclipses?|dash ?cam\\w*|lectures?|webinars?|recap|broadcast|explained|tutorials?|how to|news|b.?roll|press conference|speech|live (?:launch|coverage)|science live|how|why|studying|studies|studied|missions?|models?|presentation|aircraft|mapping|satellites?|cubesat|reveal(?:s|ed)?|years of|rocket|launch(?:es|ed)?|spacecraft|perspective view|radar|expeditions?|researchers?|mission overview'].map((x) => new RegExp(`(?<![\\p{L}])(?:${x})(?![\\p{L}])`, 'iu'));
/** Museum pieces and very old photographs are not what anybody expects as a picture of a storm. */
const OLD = /(?<![\p{L}\p{N}])(?:mezzotint|etching|engraving|lithograph|woodcut|oil on canvas|gouache|watercolou?r|wellcome|1[4-8]\d\d|19[0-6]\d)(?![\p{L}\p{N}])/iu;
/** Coloured measurements instead of a photograph. */
const MEASURED = /(?<!\p{L})(?:smap|airs|misr|modis|gpm|trmm|cloudsat|quikscat|rapidscat|aquarius|winds?|infrared|microwave|rainfall|temperatures?|observations?|measur\p{L}+|data|multi-level|simulation|support|recovery|damages?)(?!\p{L})/iu;
/** "A picture of a volcano" is not a grey strip of Mars. */
const ELSEWHERE = /(?<!\p{L})(?:mars|martian|venus|themis|hirise|magellan)(?!\p{L})/iu, SPACE = /(?<!\p{L})(?:mars|martian|venus|planets?|space|craters?|rovers?|solar system)(?!\p{L})/iu;
/** In a drawer without other words: what looks like the end of the world, and what looks like a nice evening. */
const GRIM = /(?<!\p{L})(?:red|fire|fiery|burning|blood|inferno|apocalyptic|dramatic|dark|smoke|ash)(?!\p{L})/iu, SWEET = /(?<!\p{L})(?:pink|purple|rainbow|cotton|candy|spring|blue sky)(?!\p{L})/iu;
const NEVER = /(?<![\p{L}])(?:nud(?:e|es|ity|ism)|naked|sex\p{L}*|erotic\p{L}*|porn\p{L}*|genital\p{L}*|topless|corpses?|dead bod(?:y|ies)|victims?|casualt(?:y|ies)|executions?|massacres?|holocaust|beheading)(?![\p{L}])/iu;
const SAD = /(?<![\p{L}])(?:wars?|warfare|killed|deaths?|refugees?|bomb(?:ed|ing|s)?|air ?strikes?|shelling|gaza|ukrain\p{L}*|mariupol|syria\p{L}*|hiroshima|nagasaki|september 11|terror\p{L}*|soldiers?|army|crash|funeral|memorials?|museum|protests?|people|men|women|child(?:ren)?|firefighters?|crew|astronauts?)(?![\p{L}])/iu;
const root = (w: string): string => w.toLowerCase().replace(/(?:ies)$/, 'y').replace(/(?:ing|ed|es|s)$/, ''), LITTLE = new Set(['the', 'and', 'over', 'with', 'from', 'near', 'into', 'under', 'for', 'filetype', 'very']);
export const terms = (q: string): string[] => [...new Set((q.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !LITTLE.has(w)).map(root))];
/** 0 = leave it out. Higher = fits better. */
export function fits(it: Item, words: string[], asked: string, o: { shape?: 'wide' | 'tall'; mood?: boolean; must?: RegExp } = {}): number {
  const all = `${it.title} ${it.text}`, title = it.title.toLowerCase(), text = all.toLowerCase(); if (NEVER.test(all) || (o.mood && (SAD.test(it.from === 'NASA' ? it.title : all) || DOOM.test(it.title.toLowerCase())))) return 0;
  if (o.must && !o.must.test(it.title)) return 0;
  for (const [i, r] of NOT.entries()) if (r.test(i < 5 || i > 6 ? all : it.title) && !r.test(asked) && (i !== 2 || r.test(it.title))) { if (i === 3 || i === 4) { if (r.test(it.title)) return 0; continue; } return 0; }
  if (!OLD.test(asked) && (OLD.test(it.title) || /mezzotint|engraving|oil on canvas|wellcome/i.test(all))) return 0;
  if (it.from === 'NASA' && it.kind === 'picture' && MEASURED.test(it.title) && !MEASURED.test(asked)) return 0;
  if (it.from === 'NASA' && it.kind === 'picture' && ELSEWHERE.test(all) && !SPACE.test(asked)) return 0;
  const has = (t: string, w: string): boolean => new RegExp(`(?<![\\p{L}])${w}`, 'u').test(t), inTitle = words.filter((w) => has(title, w)).length, inText = words.filter((w) => has(text, w)).length; if (words.length && inText < Math.ceil(words.length * 0.6)) return 0;
  if (it.from === 'NASA' && words.length && inTitle < Math.ceil(words.length / 2)) return 0; // their long texts name many things that are not to be seen
  let s = 2 + (inTitle * 3 + inText * 2) / Math.max(1, words.length) + it.plus * 0.6 - (it.from === 'Wikimedia Commons' ? 0 : 1); if (o.mood && it.kind === 'picture') s += (GRIM.test(it.title) ? 1 : 0) - (SWEET.test(all) ? 1 : 0);
  if (it.width && it.height) { const r = it.width / it.height, small = Math.min(it.width, it.height); if (it.kind === 'picture') { if (small < (it.from === 'Wikimedia Commons' ? 700 : 600) || r > 2.6 || r < 0.4) return 0; if (o.shape === 'tall' ? r > 0.85 : o.shape === 'wide' || o.mood ? r < 1.2 : false) return 0; if (Math.max(it.width, it.height) >= 1900) s += 1; } else { if (small < 360) return 0; if (small >= 700) s += 1; if (r < 1) s -= 1; } } else if (o.shape === 'tall') s -= 2;
  if (it.kind === 'video' && it.seconds) { if (it.seconds < 3 || it.seconds > 900) return 0; if (it.seconds >= 8 && it.seconds <= 90) s += 1; } return s;
}
/**
 * One scene of the mood: a name for the file, where to look, and the words of an owner who asks for just that. Looked at by hand in December 2026.
 * "Category:" is a drawer of Wikimedia Commons, "Openverse:" and "NASA:" are words for that source alone, anything else goes to all.
 */
export type Scene = { name: string; said: RegExp; /** what the title of a video must name: drawers hold strange things too */ must: RegExp; pictures: string[]; videos: string[] };
export const SCENES: Scene[] = [
  { name: 'burning sky', said: /^(?:(?:burning|fiery|red|blood red|bloody|flaming|orange) sk(?:y|ies)|sk(?:y|ies) on fire|fire in the sky)$/, must: /./, pictures: ['Category:Burning sky', 'Category:Red clouds', 'Openverse:fiery sunset', 'Openverse:red sky'], videos: [] },
  { name: 'lightning storm', said: /^(?:lightnings?|lightning (?:storms?|strikes?|bolts?)|thunder(?:storms?)?|thunder and lightning)$/, must: /lightning|thunder|orage|foudre|\u00e9clair|gewitter|blitz/i, pictures: ['Category:Quality images of lightning', 'Openverse:lightning storm', 'Category:Featured pictures of lightning'], videos: ['Category:Videos of lightning', 'Category:Videos of thunderstorms'] },
  { name: 'volcano', said: /^(?:volcano(?:es)?|volcan(?:o|ic) eruptions?|erupting volcano(?:es)?|lava)$/, must: /volcan|erupt|lava|fissure|spatter|k\u012blauea|kilauea|etna/i, pictures: ['Category:Volcanic eruptions at night', 'Openverse:lava volcano'], videos: ['Category:Videos of volcanic eruptions'] },
  { name: 'ruins', said: /^(?:(?:ruined|destroyed|abandoned|broken|dead|empty) (?:city|cities|buildings?|towns?|factory|factories|houses?)|ruins|city (?:in|of) ruins)$/, must: /./, pictures: ['Openverse:abandoned building', 'Category:Quality images of abandoned buildings', 'Category:Abandoned factories'], videos: [] },
  { name: 'wildfire', said: /^(?:wild ?fires?|forest fires?|burning forests?|bush ?fires?)$/, must: /wild ?fire|forest fire|bush ?fire|burning|flames|incendi/i, pictures: ['Openverse:wildfire', 'Openverse:forest fire'], videos: ['Category:Videos of wildfires'] },
  { name: 'storm clouds', said: /^(?:storms?|storm clouds?|dark clouds?|dark sk(?:y|ies)|big storms?|heavy storms?)$/, must: /storm|orage|gewitter|cumulonimbus|arcus|shelf|mammatus/i, pictures: ['Category:Shelf clouds', 'Openverse:storm clouds'], videos: ['Category:Videos of thunderstorms', 'Category:Videos of clouds'] },
  { name: 'meteor', said: /^(?:meteors?|meteor (?:showers?|rain)|meteorites?|falling stars?|shooting stars?|asteroids? falling)$/, must: /meteor|perse[i\u00e9]d|geminid|leonid|fireball|bolide/i, pictures: ['Category:Perseids', 'Category:Meteors'], videos: ['Category:Videos of meteors'] },
  { name: 'solar storm', said: /^(?:solar (?:flares?|storms?|eruptions?)|sun (?:storm|flares?|explosion))$/, must: /flare|eruption|prominence|ejection/i, pictures: [], videos: ['NASA:solar flare'] },
  { name: 'hurricane from space', said: /^(?:hurricanes?|cyclones?|typhoons?|toofan|(?:hurricane|cyclone)s? from space)$/, must: /hurricane|cyclone|typhoon/i, pictures: ['Category:Hurricanes from space', 'NASA:hurricane space station'], videos: ['NASA:views hurricane space station', 'NASA:hurricane flyover'] },
];
/** What the drawers for these words are probably called: "burning sky" -> "Burning sky", "Burning skies". */
export const drawers = (q: string, kind: Kind): string[] => { const name = q.replace(/(?<!\p{L})\p{L}/gu, (x) => x.toUpperCase()) /* "Taj Mahal" */, c = q.charAt(0).toUpperCase() + q.slice(1), many = /s$/i.test(c) ? c.slice(0, -1) : /[^aeiou]y$/.test(c) ? `${c.slice(0, -1)}ies` : `${c}s`; return kind === 'video' ? [`Category:Videos of ${many.toLowerCase()}`, `Category:Videos of ${q}`] : [...new Set([`Category:Quality images of ${q}`, `Category:${c}`, `Category:${many}`, `Category:${name}`, `Category:Exterior of the ${name}`])]; };
/** All sources together. One that does not answer is left out; only when none answers is it an error. */
export async function look(q: string, kind: Kind, o: Ask & { note?(name: string, why: string): void; without?: string[] }): Promise<Item[]> {
  const no = (n: string): boolean => !!o.without?.includes(n);
  const one = /^(Category|Openverse|NASA):/.exec(q)?.[1]; if ((one === 'NASA' && no('NASA')) || (one === 'Category' && no('Wikimedia Commons'))) return []; if (one) return one === 'Category' ? commons(q, kind, o) : (one === 'NASA' ? nasa : openverse)(q.slice(one.length + 1), kind, o);
  const library = async (): Promise<Item[]> => { let why: unknown; try { const l = await commons(q, kind, o); if (l.length) return l; } catch (e) { why = e; } o.signal.throwIfAborted(); const more = (await Promise.allSettled(drawers(q, kind).map((c) => commons(c, kind, o)))).flatMap((x) => (x.status === 'fulfilled' ? x.value : [])).map((i) => ({ ...i, text: `${i.text} ${q}` })); if (!more.length && why) throw why as Error; return more; };
  const from = ([['Wikimedia Commons', library], ['NASA', () => nasa(q, kind, o)], ...(kind === 'picture' ? [['Openverse', () => openverse(q, kind, o)]] : [])] as [string, () => Promise<Item[]>][]).filter(([n]) => !no(n)); if (!from.length) throw new Error(`I know no other free source for ${kind}s.`); const r = await Promise.allSettled(from.map(([, f]) => f())); o.signal.throwIfAborted();
  r.forEach((x, i) => { if (x.status === 'rejected') o.note?.(from[i]![0], x.reason instanceof Error ? x.reason.message : String(x.reason)); });
  if (r.every((x) => x.status === 'rejected')) throw new Error('None of the free picture sources answered. Is the internet on?'); return r.flatMap((x) => (x.status === 'fulfilled' ? x.value : []));
}
