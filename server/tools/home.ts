import * as z from 'zod';
import { defineTool, type ActionKind, type Risk } from '../../shared/index.ts';
import { kv } from '../core/db.ts';
import { HttpError } from '../core/http.ts';
import type { ModuleContext } from '../core/module.ts';

type State = { entity_id: string; state: string; attributes: Record<string, unknown> };
const DO = { turn_on: 'turn_on', turn_off: 'turn_off', toggle: 'toggle', open: 'open_cover', close: 'close_cover', stop: 'stop_cover', lock: 'lock', unlock: 'unlock', set_temperature: 'set_temperature', set_brightness: 'turn_on', set_position: 'set_cover_position', set_volume: 'volume_set', play: 'media_play', pause: 'media_pause', start: 'start', return_to_base: 'return_to_base' } as const;
const EASY = new Set(['light', 'media_player', 'fan', 'input_boolean', 'humidifier']), HEAVY = new Set(['lock', 'alarm_control_panel', 'valve', 'siren', 'water_heater', 'lawn_mower']), HIDDEN = new Set(['script', 'automation', 'scene', 'button', 'input_button']);

/** Home Assistant on the owner's own network. Only this one saved address is ever contacted, with the saved token. */
export class Home {
  private ctx: ModuleContext; private kept: { at: number; list: State[] } = { at: 0, list: [] };
  constructor(ctx: ModuleContext) { this.ctx = ctx; }
  get url(): string | undefined { return kv.get(this.ctx.db, 'tools.home') || undefined; }
  state(bad?: string): void { this.ctx.health.set({ part: 'home', label: 'Smart home', status: !this.url ? 'needs-setup' : bad ? 'broken' : 'ok', detail: bad ?? (this.url ? `Home Assistant at ${this.url}` : 'Home Assistant is not connected.'), ...(this.url ? {} : { fix: 'Only if you use Home Assistant: add its address and a long-lived token in Settings.' }) }); }
  async call<T>(method: 'GET' | 'POST', path: string, body: unknown, signal: AbortSignal, as?: { url: string; token: string }): Promise<T> {
    const base = as?.url ?? this.url, token = as?.token ?? (base ? this.ctx.secrets.get('home-assistant', base) : undefined); if (!base || !token) throw new Error('Home Assistant is not connected.');
    let r: Response; try { r = await fetch(base + path, { method, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]), headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); } catch (e) { throw new Error('Home Assistant does not answer.', { cause: e }); }
    if (!r.ok) { await r.body?.cancel(); throw new Error(r.status === 401 ? 'Home Assistant does not accept the token.' : `Home Assistant answered ${r.status}.`); } return (await r.json()) as T;
  }
  async states(signal: AbortSignal, fresh = false): Promise<State[]> { if (!fresh && Date.now() - this.kept.at < 5000) return this.kept.list; const list = await this.call<State[]>('GET', '/api/states', undefined, signal); this.kept = { at: Date.now(), list }; return list; }
  async connect(url: string, token: string, signal: AbortSignal): Promise<void> { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw new Error('The address must start with http or https.'); await this.call('GET', '/api/', undefined, signal, { url: u.origin, token }); this.ctx.secrets.set('home-assistant', token, u.origin); kv.set(this.ctx.db, 'tools.home', u.origin); this.kept = { at: 0, list: [] }; this.state(); }
  disconnect(): void { this.ctx.secrets.delete('home-assistant'); kv.set(this.ctx.db, 'tools.home', ''); this.kept = { at: 0, list: [] }; this.state(); }
  name(id: string): string { const n = this.kept.list.find((s) => s.entity_id === id)?.attributes.friendly_name; return typeof n === 'string' ? `${n} (${id})` : id; }
  /** By what the device is. Doors, locks and alarms always ask; unknown covers count as doors. */
  risk(id: string): { risk: Risk; kind: ActionKind } {
    const d = id.split('.')[0]!, k = this.kept.list.find((s) => s.entity_id === id)?.attributes.device_class;
    if (HIDDEN.has(d)) return { risk: 3, kind: 'unclear' }; if (HEAVY.has(d) || (d === 'cover' && !(typeof k === 'string' && ['blind', 'curtain', 'shade', 'shutter', 'awning'].includes(k)))) return { risk: 3, kind: 'external' };
    return EASY.has(d) ? { risk: 1, kind: 'external' } : { risk: 2, kind: 'external' };
  }
}
export function homeTools(ctx: ModuleContext): Home {
  const h = new Home(ctx), ready = () => (h.url ? true as const : 'Home Assistant is not connected'), entity = z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/).max(200);
  ctx.tools.register(defineTool({
    name: 'home_state', title: 'Look at the smart home', parallel: true, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, available: ready, description: 'State of smart home devices from Home Assistant. Use it first to find a device id.', input: z.object({ containing: z.string().max(80).optional().describe('part of a name or type, such as kitchen or light') }), preview: (a) => `Look at your home${a.containing ? `: ${a.containing}` : ''}`,
    run: async (a, c) => { const w = (a.containing ?? '').toLowerCase().split(/\s+/).filter(Boolean), l = (await h.states(c.signal, true)).filter((s) => { const t = `${s.entity_id} ${String(s.attributes.friendly_name ?? '')}`.toLowerCase(); return w.every((x) => t.includes(x)) && (w.length || !/^(automation|script|update|device_tracker|zone|sun|conversation|tts|stt|event)\./.test(s.entity_id)); }); return l.length ? l.slice(0, 150).map((s) => `${s.entity_id} "${String(s.attributes.friendly_name ?? '')}": ${s.state}${typeof s.attributes.unit_of_measurement === 'string' ? ' ' + s.attributes.unit_of_measurement : ''}`).join('\n') + (l.length > 150 ? `\n(${l.length - 150} more)` : '') : 'No device found.'; },
  }));
  ctx.tools.register(defineTool({
    name: 'home_control', title: 'Smart home', risk: (a) => h.risk(a.device).risk, kind: (a) => h.risk(a.device).kind, reversible: (a) => h.risk(a.device).risk < 3, available: ready, description: 'Control one Home Assistant device. Locks, doors, alarms and scripts always ask the owner.', input: z.object({ device: entity, action: z.enum(Object.keys(DO) as [keyof typeof DO]), value: z.number().optional().describe('degrees, or percent for brightness, position and volume') }),
    preview: (a) => `${a.action.replace(/_/g, ' ')}${a.value !== undefined ? ` ${a.value}` : ''}: ${h.name(a.device)}`,
    run: async (a, c) => {
      const known = (await h.states(c.signal)).some((s) => s.entity_id === a.device); if (!known) throw new Error(`There is no device "${a.device}". Look at home_state first.`); const domain = a.device.split('.')[0]!;
      const extra = ({ set_temperature: { temperature: a.value }, set_brightness: { brightness_pct: a.value }, set_position: { position: a.value }, set_volume: { volume_level: (a.value ?? 0) / 100 } } as Record<string, object>)[a.action] ?? {}; if (a.action.startsWith('set_') && a.value === undefined) throw new Error('A value is needed.');
      await h.call('POST', `/api/services/${domain}/${DO[a.action]}`, { entity_id: a.device, ...extra }, c.signal); await new Promise((r) => setTimeout(r, 400)); const now = (await h.states(c.signal, true)).find((s) => s.entity_id === a.device); return `${a.device} is now ${now?.state ?? 'unknown'}.`;
    },
  }));
  ctx.http.route('GET /api/home', {}, () => ({ connected: !!h.url, url: h.url }));
  ctx.http.route('POST /api/home', { body: z.object({ url: z.string().max(300), token: z.string().min(10).max(1000) }) }, async (r) => { try { await h.connect(r.body.url, r.body.token, r.signal); } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : String(e)); } await ctx.tools.recheck(); return { ok: true }; });
  ctx.http.route('DELETE /api/home', {}, async () => { h.disconnect(); await ctx.tools.recheck(); return { ok: true }; });
  return h;
}
