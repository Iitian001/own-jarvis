import { XMLParser } from 'fast-xml-parser';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { calculate } from './calc.ts';
import { firstThatWorks, getJson, pageText, safeGet } from './net.ts';

const MIN = 60_000, enc = encodeURIComponent;
export type Place = { name: string; country?: string; code?: string; lat: number; lon: number; tz: string };
export async function findPlace(q: string, signal: AbortSignal): Promise<Place> {
  const ask = async (name: string) => (await getJson<{ results?: { name: string; admin1?: string; country?: string; country_code?: string; latitude: number; longitude: number; timezone: string }[] }>(`https://geocoding-api.open-meteo.com/v1/search?name=${enc(name)}&count=10`, { signal, keepMs: 30 * 864e5 })).results ?? [];
  const [first = '', ...rest] = q.split(',').map((x) => x.trim()), list = await ask(first), hint = rest.join(' ').toLowerCase();
  const r = (hint && list.find((x) => [x.admin1, x.country, x.country_code].some((y) => y && (y.toLowerCase() === hint || hint.includes(y.toLowerCase()))))) || list[0]; if (!r) throw new Error(`I could not find a place called "${q}".`);
  return { name: r.name, country: r.country, code: r.country_code, lat: r.latitude, lon: r.longitude, tz: r.timezone };
}
let cities: Map<string, string> | undefined;
/** The time zone of a big city by this machine's own table: no question to the web, so the answer is there at once. Names that stand there twice are left to the web. */
export function cityZone(place: string): string | undefined {
  if (!cities) { const n = new Map<string, string[]>(), old: Record<string, string> = { Calcutta: 'kolkata', Saigon: 'ho chi minh city', Rangoon: 'yangon', Katmandu: 'kathmandu' }; for (const z of Intl.supportedValuesOf('timeZone')) { const p = z.split('/'), city = p.at(-1)!; if (p.length < 2 || /^(?:Antarctica|Arctic|Etc)$/.test(p[0]!)) continue; const k = old[city] ?? city.replace(/_/g, ' ').toLowerCase(); n.set(k, [...(n.get(k) ?? []), z]); } n.delete('san juan'); n.delete('santa isabel'); cities = new Map([...n].flatMap(([k, z]) => (z.length === 1 && z[0]!.split('/').length === 2 ? [[k, z[0]!] as const] : []))); }
  return cities.get(place.trim().toLowerCase());
}
export const zone = (ctx: ModuleContext): string => { const t = ctx.settings.get().owner.timezone; try { if (t) { new Intl.DateTimeFormat('en', { timeZone: t }); return t; } } catch { /* use the laptop's */ } return Intl.DateTimeFormat().resolvedOptions().timeZone; };

const SKY: [number[], string][] = [[[0], 'clear'], [[1], 'mostly clear'], [[2], 'partly cloudy'], [[3], 'cloudy'], [[45, 48], 'fog'], [[51, 53, 55, 56, 57], 'drizzle'], [[61, 80], 'light rain'], [[63, 81], 'rain'], [[65, 82], 'heavy rain'], [[66, 67], 'freezing rain'], [[71, 85], 'light snow'], [[73, 77], 'snow'], [[75, 86], 'heavy snow'], [[95], 'thunderstorm'], [[96, 99], 'thunderstorm with hail']];
const sky = (c: number) => SKY.find(([l]) => l.includes(c))?.[1] ?? 'unknown';
const metSky = (s: string) => s.replace(/_(day|night|polartwilight)$/, '').replace('clearsky', 'clear').replace('partlycloudy', 'partly cloudy').replace(/(light|heavy)(?=[a-z])/, '$1 ').replace(/(rain|snow|sleet)showers/, '$1 showers').replace('andthunder', ' and thunder').replace('fair', 'mostly clear');
export type Weather = { place: string; now: { temp: number; feels?: number; sky: string; wind: number; humidity?: number }; days: { date: string; min: number; max: number; sky: string; rain?: number }[]; units: 'metric' | 'imperial'; source: string };
export async function weather(ctx: ModuleContext, where: string | undefined, days: number, signal: AbortSignal): Promise<Weather> {
  const o = ctx.settings.get().owner, q = where?.trim() || o.place; if (!q) throw new Error('I do not know where you are. Tell me a town, or save your place in Settings.');
  const p = await findPlace(q, signal), name = [p.name, p.country].filter(Boolean).join(', '), us = o.units === 'imperial', lat = p.lat.toFixed(3), lon = p.lon.toFixed(3);
  const t = (c: number) => Math.round(us ? c * 1.8 + 32 : c), w = (ms: number) => Math.round(us ? ms * 2.23694 : ms * 3.6);
  return (await firstThatWorks<Weather>([
    ['Open-Meteo', async () => { const r = await getJson<{ current: Record<string, number>; daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[] } }>(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&wind_speed_unit=ms&forecast_days=${days}`, { signal, keepMs: 10 * MIN }), c = r.current;
      return { place: name, units: o.units, source: 'Open-Meteo.com', now: { temp: t(c.temperature_2m!), feels: t(c.apparent_temperature!), sky: sky(c.weather_code!), wind: w(c.wind_speed_10m!), humidity: Math.round(c.relative_humidity_2m!) }, days: r.daily.time.map((d, i) => ({ date: d, min: t(r.daily.temperature_2m_min[i]!), max: t(r.daily.temperature_2m_max[i]!), sky: sky(r.daily.weather_code[i]!), rain: r.daily.precipitation_probability_max[i] ?? undefined })) }; }],
    ['MET Norway', async () => {
      type Step = { time: string; data: { instant: { details: Record<string, number> }; next_1_hours?: { summary: { symbol_code: string } }; next_6_hours?: { summary: { symbol_code: string } } } };
      const s = (await getJson<{ properties: { timeseries: Step[] } }>(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`, { signal, keepMs: 10 * MIN })).properties.timeseries, f = s[0]!, code = (x: Step) => x.data.next_1_hours?.summary.symbol_code ?? x.data.next_6_hours?.summary.symbol_code ?? '';
      const by = new Map<string, { t: number[]; sky: string }>(), local = new Intl.DateTimeFormat('en-CA', { timeZone: p.tz }), hour = new Intl.DateTimeFormat('en-GB', { timeZone: p.tz, hour: '2-digit' });
      for (const x of s) { const at = Date.parse(x.time), d = local.format(at), e = by.get(d) ?? { t: [], sky: '' }; e.t.push(x.data.instant.details.air_temperature!); const h = Number(hour.format(at)); if (code(x) && (!e.sky || (h >= 11 && h <= 14))) e.sky = metSky(code(x)); by.set(d, e); }
      const n = f.data.instant.details; return { place: name, units: o.units, source: 'MET Norway', now: { temp: t(n.air_temperature!), sky: metSky(code(f)), wind: w(n.wind_speed!), humidity: Math.round(n.relative_humidity!) }, days: [...by].slice(0, days).map(([date, e]) => ({ date, min: t(Math.min(...e.t)), max: t(Math.max(...e.t)), sky: e.sky })) }; }],
  ], signal)).value;
}
const dayName = (d: string, i: number) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }));
export const weatherText = (w: Weather): string => { const d = w.units === 'imperial' ? '°F' : '°C'; return `${w.place}: ${w.now.temp}${d}, ${w.now.sky}${w.now.feels !== undefined && Math.abs(w.now.feels - w.now.temp) > 2 ? `, feels like ${w.now.feels}${d}` : ''}, wind ${w.now.wind} ${w.units === 'imperial' ? 'mph' : 'km/h'}.\n${w.days.map((x, i) => `${dayName(x.date, i)}: ${x.min} to ${x.max}${d}, ${x.sky}${x.rain !== undefined ? `, ${x.rain}% chance of rain` : ''}`).join('\n')}\nSource: ${w.source}`; };

export type News = { title: string; url: string; source?: string; when?: string };
const xml = new XMLParser({ ignoreAttributes: false, isArray: (n) => n === 'item' || n === 'entry', processEntities: true });
/** RSS and Atom. */
export function parseFeed(s: string): News[] {
  type Raw = Record<string, unknown>; const d = xml.parse(s) as { rss?: { channel?: { item?: Raw[]; title?: string } }; feed?: { entry?: Raw[]; title?: unknown }; 'rdf:RDF'?: { item?: Raw[] } };
  const text = (v: unknown): string => (v && typeof v === 'object' ? String((v as Raw)['#text'] ?? '') : String(v ?? '')).slice(0, 5000).replace(/<[^<>]+>/g, '').replace(/\s+/g, ' ').trim();
  return (d.rss?.channel?.item ?? d['rdf:RDF']?.item ?? d.feed?.entry ?? []).map((i) => {
    const l = i.link, url = Array.isArray(l) ? String(((l as Raw[]).find((x) => x['@_rel'] === 'alternate') ?? l[0] as Raw)['@_href'] ?? '') : l && typeof l === 'object' ? String((l as Raw)['@_href'] ?? '') : String(l ?? ''), src = text(i.source), ms = Date.parse(text(i.pubDate ?? i.published ?? i.updated ?? i['dc:date']));
    let title = text(i.title); if (src && title.endsWith(` - ${src}`)) title = title.slice(0, -src.length - 3); return { title, url, ...(src ? { source: src } : {}), ...(Number.isFinite(ms) ? { when: new Date(ms).toISOString() } : {}) };
  }).filter((x) => x.title && /^https?:/.test(x.url));
}
export async function news(ctx: ModuleContext, topic: string | undefined, max: number, signal: AbortSignal, region?: string): Promise<News[]> {
  const o = ctx.settings.get().owner, lang = o.language || 'en'; let cc = region?.toUpperCase();
  if (!cc && o.place) cc = (await findPlace(o.place, signal).catch(() => undefined))?.code; cc ??= lang === 'en' ? 'GB' : lang.slice(0, 2).toUpperCase();
  const tail = `hl=${enc(lang === 'en' ? `en-${cc}` : lang)}&gl=${enc(cc)}&ceid=${enc(cc)}:${enc(lang.slice(0, 2))}`;
  return (await firstThatWorks<News[]>([
    ['Google News', async () => { const l = parseFeed(await getJson<string>(topic ? `https://news.google.com/rss/search?q=${enc(topic)}&${tail}` : `https://news.google.com/rss?${tail}`, { signal, text: true, keepMs: 10 * MIN })); if (!l.length) throw new Error('nothing found'); return l; }],
    ['BBC', async () => { const l = parseFeed(await getJson<string>('https://feeds.bbci.co.uk/news/rss.xml', { signal, text: true, keepMs: 10 * MIN })).map((x) => ({ ...x, source: 'BBC' })), w = topic?.toLowerCase().split(/\s+/) ?? [], f = w.length ? l.filter((x) => w.some((y) => x.title.toLowerCase().includes(y))) : l; if (!f.length) throw new Error('nothing on that topic'); return f; }],
  ], signal)).value.slice(0, max);
}
const COINS: Record<string, string> = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', XRP: 'ripple', DOGE: 'dogecoin', ADA: 'cardano', BNB: 'binancecoin', LTC: 'litecoin' };
export type Quote = { symbol: string; name?: string; price: number; currency: string; changePct?: number; at?: string; source: string };
export async function quote(symbol: string, signal: AbortSignal): Promise<Quote> {
  const s = symbol.trim().toUpperCase(), coin = COINS[s.replace(/-?USD$/, '')];
  return (await firstThatWorks<Quote>([
    ...(coin ? [['CoinGecko', async () => { const r = (await getJson<Record<string, { usd: number; usd_24h_change?: number }>>(`https://api.coingecko.com/api/v3/simple/price?ids=${coin}&vs_currencies=usd&include_24hr_change=true`, { signal, keepMs: MIN }))[coin]; if (!r) throw new Error('no price'); return { symbol: s, name: coin, price: r.usd, currency: 'USD', changePct: r.usd_24h_change, source: 'CoinGecko' }; }] as [string, () => Promise<Quote>]] : []),
    ['Yahoo Finance', async () => { const m = (await getJson<{ chart: { result?: { meta: { currency: string; symbol: string; shortName?: string; regularMarketPrice: number; chartPreviousClose?: number; previousClose?: number; regularMarketTime?: number } }[]; error?: { description: string } } }>(`https://query1.finance.yahoo.com/v8/finance/chart/${enc(coin ? s.replace(/-?USD$/, '') + '-USD' : s)}?interval=1d&range=1d`, { signal, keepMs: MIN })).chart.result?.[0]?.meta; if (!m?.regularMarketPrice) throw new Error('no such symbol'); const prev = m.previousClose ?? m.chartPreviousClose; return { symbol: m.symbol, name: m.shortName, price: m.regularMarketPrice, currency: m.currency, changePct: prev ? (m.regularMarketPrice / prev - 1) * 100 : undefined, at: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString() : undefined, source: 'Yahoo Finance' }; }],
  ], signal)).value;
}
/** A feed the owner chose, read with the safe reader. */
export const feed = async (url: string, signal: AbortSignal): Promise<News[]> => parseFeed(pageText(await safeGet(url, { signal, headers: { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } })));

export function infoTools(ctx: ModuleContext): void {
  const T = ctx.tools, out = { egress: true, returnsUntrusted: true };
  // These go to one fixed service each, with a short question. The answer from weather and price services is numbers, not outside text.
  T.register(defineTool({
    name: 'weather', title: 'Weather', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, flow: { egress: true }, target: () => ({ site: 'open-meteo.com' }), description: 'Weather now and for the next days. Without a place it uses the owner\'s own.',
    input: z.object({ place: z.string().max(80).optional().describe('town, or "town, country"'), days: z.number().int().min(1).max(10).default(3) }), preview: (a) => `Weather for ${a.place ?? 'your place'}`,
    run: async (a, c) => { const w = await weather(ctx, a.place, a.days, c.signal); c.card({ kind: 'weather', title: w.place, text: weatherText(w), data: w, source: w.source }); return weatherText(w); },
  }));
  T.register(defineTool({
    name: 'news', title: 'News', parallel: true, risk: 0, kind: 'read', reversible: true, flow: out, target: () => ({ site: 'news.google.com' }), description: 'Latest headlines, or news about one topic.',
    input: z.object({ topic: z.string().max(120).optional(), region: z.string().length(2).optional().describe('country code'), count: z.number().int().min(1).max(20).default(8) }), preview: (a) => (a.topic ? `News about ${a.topic}` : 'Latest news'),
    run: async (a, c) => { const l = await news(ctx, a.topic, a.count, c.signal, a.region); c.card({ kind: 'news', title: a.topic ? `News: ${a.topic}` : 'News', data: l, text: l.map((x) => x.title).join('\n') }); return l.map((x, i) => `${i + 1}. ${x.title}${x.source ? ` (${x.source})` : ''}${x.when ? `, ${x.when.slice(0, 16).replace('T', ' ')} UTC` : ''}\n${x.url}`).join('\n'); },
  }));
  T.register(defineTool({
    name: 'markets', title: 'Prices', parallel: true, risk: 0, kind: 'read', reversible: true, flow: { egress: true }, target: () => ({ site: 'query1.finance.yahoo.com' }), description: 'Latest price of shares, funds, indexes or coins by symbol, for example AAPL, ^GSPC, RELIANCE.NS, BTC. May be delayed.',
    input: z.object({ symbols: z.array(z.string().regex(/^[\w.^=-]{1,15}$/)).min(1).max(10) }), preview: (a) => `Prices of ${a.symbols.join(', ')}`,
    run: async (a, c) => { const l = await Promise.all(a.symbols.map((s) => quote(s, c.signal).catch((e: unknown) => ({ symbol: s, error: e instanceof Error ? e.message : String(e) })))), good = l.filter((x): x is Quote => 'price' in x); if (!good.length) throw new Error(l.map((x) => ('error' in x ? x.error : '')).join(' ')); c.card({ kind: 'markets', title: 'Prices', data: good, text: good.map((q) => `${q.symbol} ${q.price} ${q.currency}`).join('\n'), source: [...new Set(good.map((x) => x.source))].join(', ') }); return { prices: l, note: 'These prices may be delayed.' }; },
  }));
  T.register(defineTool({
    name: 'convert_currency', title: 'Convert money', parallel: true, risk: 0, kind: 'read', reversible: true, flow: { egress: true }, target: () => ({ site: 'open.er-api.com' }), description: 'Convert an amount between currencies with today\'s rate.', input: z.object({ amount: z.number().default(1), from: z.string().regex(/^[a-zA-Z]{3}$/), to: z.string().regex(/^[a-zA-Z]{3}$/) }), preview: (a) => `${a.amount} ${a.from} in ${a.to}`,
    run: async (a, c) => { const f = a.from.toUpperCase(), t = a.to.toUpperCase(), r = await firstThatWorks<{ rate?: number; date: string }>([['ExchangeRate-API', async () => { const x = await getJson<{ rates: Record<string, number>; time_last_update_utc: string }>(`https://open.er-api.com/v6/latest/${f}`, { signal: c.signal, keepMs: 3600e3 }); return { rate: x.rates[t], date: x.time_last_update_utc.slice(5, 16) }; }], ['Frankfurter', async () => { const x = await getJson<{ rates: Record<string, number>; date: string }>(`https://api.frankfurter.dev/v1/latest?base=${f}&symbols=${t}`, { signal: c.signal, keepMs: 3600e3 }); return { rate: x.rates[t], date: x.date }; }]], c.signal); if (!r.value.rate) throw new Error(`No rate for ${f} to ${t}.`); return `${a.amount} ${f} = ${(a.amount * r.value.rate).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${t} (rate ${r.value.rate}, ${r.value.date}, ${r.from})`; },
  }));
  T.register(defineTool({
    name: 'world_time', title: 'Time in a place', parallel: true, risk: 0, kind: 'read', reversible: true, flow: { egress: true }, target: () => ({ site: 'geocoding-api.open-meteo.com' }), description: 'Date and time now in a town, and the difference to the owner\'s clock.', input: z.object({ place: z.string().min(2).max(80) }), preview: (a) => `Time in ${a.place}`,
    run: async (a, c) => { const known = cityZone(a.place), p = known ? { name: a.place.trim().replace(/(^|\s)\p{L}/gu, (x) => x.toUpperCase()), tz: known, country: undefined } : await findPlace(a.place, c.signal), now = new Date(), off = (z: string) => Date.parse(now.toLocaleString('en-US', { timeZone: z }) + ' UTC'), h = (off(p.tz) - off(zone(ctx))) / 3600e3; return `${[p.name, p.country].filter(Boolean).join(', ')}: ${now.toLocaleString('en-GB', { timeZone: p.tz, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} (${h === 0 ? 'same time as here' : `${Math.abs(Math.round(h * 100) / 100)} hours ${h > 0 ? 'ahead' : 'behind'}`})`; },
  }));
  T.register(defineTool({
    name: 'calculate', title: 'Calculate', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, description: 'Exact arithmetic: + - * / ^ %, brackets, sqrt, round, sin, cos, tan, log, ln, abs, min, max, pi, e. "20% of 80" works too.', input: z.object({ expression: z.string().min(1).max(500) }), preview: (a) => a.expression, run: async (a) => `${a.expression} = ${calculate(a.expression)}`,
  }));
}
