import { SAFE_SECTIONS, Settings, type SettingsPatch, type SettingsSection } from '../../shared/index.ts';
import type { Audit } from './audit.ts';
import type { Bus } from './bus.ts';
import type { Db } from './db.ts';

export class SettingsStore {
  private db: Db; private bus: Bus; private audit: Audit; private now: Settings;
  constructor(db: Db, bus: Bus, audit: Audit) {
    this.db = db; this.bus = bus; this.audit = audit; const raw: Record<string, unknown> = {};
    for (const r of db.prepare('select * from settings').all() as { section: string; value: string }[]) {
      const shape = Settings.shape[r.section as SettingsSection]; if (!shape) continue;
      let v: unknown; try { v = JSON.parse(r.value); } catch { continue; } const p = shape.safeParse(v); if (p.success) raw[r.section] = p.data; // a damaged section falls back to safe defaults
    }
    this.now = Settings.parse(raw);
  }
  get(): Settings { return this.now; }
  /** ONLY for the owner's own click (core/routes.ts). */
  ownerPatch(patch: SettingsPatch): Settings {
    const next = Settings.parse(Object.fromEntries(Object.keys(Settings.shape).map((k) => [k, { ...this.now[k as SettingsSection], ...patch[k as SettingsSection] }])));
    const save = this.db.prepare('insert into settings values(?,?) on conflict(section) do update set value=excluded.value');
    this.db.transaction(() => { for (const k of Object.keys(patch)) if (k in Settings.shape) save.run(k, JSON.stringify(next[k as SettingsSection])); })();
    this.now = next; this.audit.add('owner', 'settings', patch); this.bus.emit({ type: 'settings', settings: next }); return next;
  }
  /** For parts and voice commands. Refuses anything that could weaken safety. */
  patch(patch: SettingsPatch): Settings {
    for (const k of Object.keys(patch)) if (!SAFE_SECTIONS.has(k as SettingsSection)) throw new Error(`Only the owner can change "${k}" settings.`);
    return this.ownerPatch(patch);
  }
}
export type SettingsApi = Pick<SettingsStore, 'get' | 'patch'>;
