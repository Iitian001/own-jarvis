import { useState } from 'react';
import { fail, part, toast } from '../../lib/store.ts';
import { useLoad } from '../../parts/ui.tsx';

/** The owner's own names for pages and programs. Only this page and the owner's own sentence can change them. */
export function OwnNames() {
  const { data, again } = useLoad(() => part('GET /api/own-names'), []), [name, setName] = useState(''), [what, setWhat] = useState(''), [why, setWhy] = useState(''), [busy, setBusy] = useState(false); if (!data) return null;
  const add = async (): Promise<void> => { setBusy(true); setWhy(''); try { const r = await part('PUT /api/own-names', { body: { name: name.trim(), what: what.trim() } }); if (!r.ok) { setWhy(r.why ?? 'That did not work.'); return; } toast(`Saved. Say "open ${name.trim()}".`); setName(''); setWhat(''); again(); } catch (e) { fail(e); } finally { setBusy(false); } };
  return <><h3>Your own names</h3><p className="muted">Call a page or a program what you like. You can also say "call music.example.in my music app", and then "open my music app and play the top song".</p>
    {data.names.length ? <ul className="list">{data.names.map((n) => <li key={n.key}><div><b className="plain">{n.name}</b><p>{n.what}</p></div><button aria-label={`Remove the name ${n.name}`} onClick={() => { void part('DELETE /api/own-names/:key', { params: { key: n.key } }).then(again, fail); }}>Remove</button></li>)}</ul> : <p className="muted">No names yet.</p>}
    <form className="row" onSubmit={(e) => { e.preventDefault(); void add(); }}><input className="field" aria-label="Name" placeholder="my music app" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><input className="field" aria-label="Address or program" placeholder="music.example.in, or a program" maxLength={500} value={what} onChange={(e) => setWhat(e.target.value)} /><button className="primary" disabled={busy || !name.trim() || !what.trim()}>Add</button></form>
    {why ? <p role="alert">{why}</p> : null}</>;
}
