import { fail, part } from '../../lib/store.ts';
import { Fold, Pick, useLoad } from '../../parts/ui.tsx';

type How = 'auto' | 'app' | 'web';
const FIRST = ['whatsapp', 'telegram', 'youtube', 'instagram', 'spotify', 'gmail'];
/** Program or web version, for each service. "Automatic": what is open already, then the program, then the web version. */
export function WebVersions() {
  const { data, again } = useLoad(() => part('GET /api/web-versions'), []); if (!data) return null;
  const set = (id: string, how: How): void => { void part('PUT /api/web-versions', { body: { id, how } }).then(again, fail); };
  const line = (s: (typeof data.sites)[number]) => <Pick key={s.id} label={s.name} hint={s.how === 'app' && !s.installed ? 'The program is not installed, so the web version opens.' : undefined} value={s.how} set={(how: How) => set(s.id, how)} options={[['auto', s.installed ? 'Automatic: the program' : 'Automatic: web version'], ['app', 'Always the program'], ['web', 'Always the web version']]} />;
  const top = data.sites.filter((s) => FIRST.includes(s.id) || s.how !== 'auto'), rest = data.sites.filter((s) => !top.includes(s));
  return <><h3>Program or web version</h3><p className="muted">What opens when you say "open WhatsApp". You can also say "always use the web version of WhatsApp".</p>{top.map(line)}{rest.length ? <Fold title="More services" note={`${rest.length}`}>{rest.map(line)}</Fold> : null}</>;
}
