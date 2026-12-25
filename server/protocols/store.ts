import { randomUUID } from 'node:crypto';
import * as z from 'zod';
import type { Protocol, ProtocolRun, ProtocolStart, ProtocolStep } from '../../shared/index.ts';
import { kv, type Db } from '../core/db.ts';
import type { Ready } from './ready.ts';

const Name = z.string().min(1).max(80), Place = z.enum(['left', 'right', 'top', 'bottom', 'topleft', 'topright', 'bottomleft', 'bottomright', 'center', 'next', 'max', 'min']), level = z.number().int().min(0).max(100).optional(), by = z.number().int().min(-100).max(100).optional();
/** Strict on purpose: a row that holds anything else, such as a stored yes, is not used. */
export const StepShape: z.ZodType<ProtocolStep> = z.discriminatedUnion('do', [
  z.strictObject({ do: z.literal('open'), name: Name, place: Place.optional() }), z.strictObject({ do: z.literal('place'), name: Name, place: Place }), z.strictObject({ do: z.literal('close'), name: Name }), z.strictObject({ do: z.literal('closeAll'), mine: z.literal(true).optional() }),
  z.strictObject({ do: z.literal('volume'), level, by, mute: z.boolean().optional() }), z.strictObject({ do: z.literal('brightness'), level, by }), z.strictObject({ do: z.literal('media'), what: z.enum(['play', 'pause', 'next', 'prev']) }), z.strictObject({ do: z.literal('say'), words: z.string().min(1).max(300) }), z.strictObject({ do: z.literal('event'), day: z.enum(['today', 'tomorrow']) }),
  z.strictObject({ do: z.literal('briefing') }), z.strictObject({ do: z.literal('weather') }), z.strictObject({ do: z.literal('sort') }), z.strictObject({ do: z.literal('wait'), seconds: z.number().int().min(1).max(600) }), z.strictObject({ do: z.literal('lock') }), z.strictObject({ do: z.literal('order'), words: z.string().min(2).max(400) }),
]);
const When = z.discriminatedUnion('type', [z.strictObject({ type: z.literal('once'), at: z.number().int() }), z.strictObject({ type: z.literal('cron'), cron: z.string().max(100), tz: z.string().max(60), days: z.number().int().min(1).max(366).optional(), from: z.string().max(10).optional() }), z.strictObject({ type: z.literal('every'), minutes: z.number().min(5).max(525_600) })]);
export const StartShape: z.ZodType<ProtocolStart> = z.discriminatedUnion('on', [z.strictObject({ on: z.literal('time'), when: When }), z.strictObject({ on: z.literal('boot') }), z.strictObject({ on: z.literal('wake') }), z.strictObject({ on: z.literal('open'), app: Name }), z.strictObject({ on: z.literal('close'), app: Name }), z.strictObject({ on: z.literal('battery'), below: z.number().int().min(3).max(95) }), z.strictObject({ on: z.literal('charger'), plugged: z.boolean() }), z.strictObject({ on: z.literal('download') }), z.strictObject({ on: z.literal('network'), name: Name })]) as z.ZodType<ProtocolStart>;
export const MOST = { steps: 30, starts: 6, phrases: 6, protocols: 100 };

type Row = { id: string; name: string; phrases: string; steps: string; starts: string; enabled: number; ready: string | null; about: string | null; updated: number };
/** Without the plain sentence, which is made anew each time. */
const bare = (l: object[]): unknown[] => l.map((v) => { const { text: _, ...r } = v as { text?: string }; return r; });
export class Store {
  private db: Db; private tell: { step(s: ProtocolStep): string; start(s: ProtocolStart): string };
  constructor(db: Db, tell: Store['tell']) { this.db = db; this.tell = tell; }
  private read(r: Row): Protocol | undefined {
    try { const steps = z.array(StepShape).max(MOST.steps).parse(JSON.parse(r.steps)), starts = z.array(StartShape).max(MOST.starts).parse(JSON.parse(r.starts)); return { id: r.id, name: r.name, phrases: z.array(z.string().min(1)).max(MOST.phrases).parse(JSON.parse(r.phrases)), steps: steps.map((s) => ({ ...s, text: this.tell.step(s) })), starts: starts.map((s) => ({ ...s, text: this.tell.start(s) })), on: !!r.enabled, ready: !!r.ready, ...(r.about ? { about: r.about } : {}), updated: r.updated }; } catch { return undefined; }
  }
  list(): Protocol[] { return (this.db.prepare('select * from protocols order by ready is not null, name collate nocase').all() as Row[]).flatMap((r) => this.read(r) ?? []); }
  get(id: string): Protocol | undefined { const r = this.db.prepare('select * from protocols where id=?').get(id) as Row | undefined; return r && this.read(r); }
  save(p: { id?: string; name: string; phrases: string[]; steps: ProtocolStep[]; starts: ProtocolStart[] }, more: { on?: boolean; ready?: string; about?: string } = {}): string {
    const id = p.id ?? randomUUID(), steps = JSON.stringify(z.array(StepShape).min(1).max(MOST.steps).parse(bare(p.steps))), starts = JSON.stringify(z.array(StartShape).max(MOST.starts).parse(bare(p.starts)));
    if (!p.id && (this.db.prepare('select count(*) from protocols').pluck().get() as number) >= MOST.protocols) throw new Error('That are too many protocols. Delete one first.');
    this.db.prepare('insert into protocols(id,name,phrases,steps,starts,enabled,ready,about,updated) values(@id,@name,@phrases,@steps,@starts,@on,@ready,@about,@now) on conflict(id) do update set name=@name, phrases=@phrases, steps=@steps, starts=@starts, enabled=@on, updated=@now').run({ id, name: p.name.slice(0, 60), phrases: JSON.stringify(p.phrases.slice(0, MOST.phrases)), steps, starts, on: more.on === false ? 0 : 1, ready: more.ready ?? null, about: more.about ?? null, now: Date.now() }); return id;
  }
  /** New steps from the owner: from now on it is his own, not a ready-made one. It does not come back as one either. */
  adopt(id: string): void { this.db.prepare('update protocols set ready=null, about=null where id=?').run(id); }
  turn(id: string, on: boolean): boolean { return this.db.prepare('update protocols set enabled=?, updated=? where id=?').run(on ? 1 : 0, Date.now(), id).changes === 1; }
  remove(id: string): boolean { return this.db.prepare('delete from protocols where id=?').run(id).changes === 1; }
  runs(max = 20): ProtocolRun[] { return (this.db.prepare('select body from protocol_runs order by started desc limit ?').pluck().all(max) as string[]).flatMap((b) => { try { const r = JSON.parse(b) as ProtocolRun; return Array.isArray(r?.rows) ? [r] : []; } catch { return []; } }); }
  /** The ready ones are put in once. One the owner deleted does not come back. */
  seed(list: (Ready & { steps: ProtocolStep[]; starts2: ProtocolStart[] })[]): void {
    let before: unknown; try { before = JSON.parse(kv.get(this.db, 'protocols.ready') ?? '[]'); } catch { /* damaged: the ones still there tell */ } const had = new Set([...(Array.isArray(before) ? before as string[] : []), ...(this.db.prepare('select ready from protocols where ready is not null').pluck().all() as string[])]), fresh = list.filter((r) => !had.has(r.key)); if (!fresh.length) return;
    this.db.transaction(() => { for (const r of fresh) { this.save({ name: r.name, phrases: r.phrases, steps: r.steps, starts: r.starts2 }, { on: false, ready: r.key, about: r.about }); had.add(r.key); } kv.set(this.db, 'protocols.ready', JSON.stringify([...had])); })();
  }
}
