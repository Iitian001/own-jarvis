/** Extra voice settings: how well Jarvis hears, and an own online audio service. Show it inside the Voice settings: <VoiceMore />. */
import { useEffect, useState } from 'react';
import type { VoiceInfo, VoiceRemote } from '../../../shared/part-api.ts';
import type { Settings } from '../../../shared/index.ts';
import { call } from '../lib/link.ts';
import { Fold, Pick } from '../parts/ui.tsx';

const ASK = { stt: 'Turn my speech into text there', tts: 'Speak with a voice from there' } as const;
export function VoiceMore({ settings }: { settings: Settings['voice'] }) {
  const [info, setInfo] = useState<VoiceInfo>(), [bad, setBad] = useState(''), load = () => call<VoiceInfo>('GET', '/api/voice').then(setInfo, (e: Error) => setBad(e.message)); useEffect(() => { void load(); }, []);
  if (!info) return bad ? <p role="alert">{bad}</p> : null;
  return <>
    <Pick label="Hearing" hint="Automatic picks what this laptop can do quickly." value={settings.sttModel} set={(sttModel) => { call('PATCH', '/api/settings', { voice: { sttModel } }).then(load, (e: Error) => setBad(e.message)); }} options={[['', 'Automatic'], ...info.hearing.map((h) => [h.id, h.ready || !h.mb ? h.label : `${h.label}, ${h.mb} MB to download`] as const)]} />
    <Fold title="Use an online audio service"><p>Optional. For any address that works like OpenAI's. Only words meant for Jarvis are sent there, and this laptop takes over when it does not answer.</p>
      {(['stt', 'tts'] as const).map((k) => <Remote key={k} kind={k} now={info.remote[k]} saved={load} />)}</Fold>
    {bad ? <p role="alert">{bad}</p> : null}
  </>;
}
function Remote({ kind, now, saved }: { kind: 'stt' | 'tts'; now: VoiceRemote | null; saved(): Promise<void> }) {
  const [v, set] = useState({ baseURL: now?.baseURL ?? '', model: now?.model ?? '', voice: now?.voice ?? '', key: '' }), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const save = async (body: unknown, done: string) => { setBusy(true); try { await call('PUT', '/api/voice/remote', { [kind]: body }); setNote(done); set((x) => ({ ...x, key: '' })); await saved(); } catch (e) { setNote((e as Error).message); } finally { setBusy(false); } };
  const box = (k: keyof typeof v, label: string, hint = '') => <label className="setting"><span>{label}</span><input className="field" type={k === 'key' ? 'password' : 'text'} autoComplete="off" spellCheck={false} value={v[k]} placeholder={hint} onChange={(e) => set({ ...v, [k]: e.target.value })} /></label>;
  return <form onSubmit={(e) => { e.preventDefault(); void save({ baseURL: v.baseURL.trim(), model: v.model.trim(), ...(kind === 'tts' && v.voice ? { voice: v.voice.trim() } : {}), ...(v.key ? { key: v.key } : {}) }, 'Saved.'); }}>
    <h4>{ASK[kind]}</h4>{box('baseURL', 'Address', 'https://api.openai.com/v1')}{box('model', 'Model')}{kind === 'tts' ? box('voice', 'Voice name') : null}{box('key', 'Key', now?.hasKey ? 'Saved. Type to replace it.' : '')}
    <div className="row"><button disabled={busy || !v.baseURL || !v.model}>Save</button>{now ? <button type="button" className="quiet" disabled={busy} onClick={() => { set({ baseURL: '', model: '', voice: '', key: '' }); void save(null, 'Removed. This laptop does it now.'); }}>Stop using it</button> : null}</div>{note ? <p role="status">{note}</p> : null}
  </form>;
}
