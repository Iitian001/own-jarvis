import { useState } from 'react';
import type { Contact } from '../../../../shared/index.ts';
import { defineView } from '../../lib/define-view.ts';
import { fail, part, toast, useStore } from '../../lib/store.ts';
import { Empty, Loading, Page, Sure, Trouble, useLoad } from '../../parts/ui.tsx';

type Draft = { name: string; nicknames: string; phone: string; email: string };
const blank = (): Draft => ({ name: '', nicknames: '', phone: '', email: '' });
const from = (c: Contact): Draft => ({ name: c.name, nicknames: c.nicknames.join(', '), phone: c.phone ?? '', email: c.email ?? '' });
const body = (d: Draft) => ({ name: d.name.trim(), nicknames: d.nicknames.split(',').map((s) => s.trim()).filter(Boolean), ...(d.phone.trim() ? { phone: d.phone.trim() } : {}), ...(d.email.trim() ? { email: d.email.trim() } : {}) });

function Form({ value, set, save, cancel, label }: { value: Draft; set(v: Draft): void; save(): void; cancel?: () => void; label: string }) {
  return <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <label>Name<input className="field" value={value.name} maxLength={80} autoComplete="name" onChange={(e) => set({ ...value, name: e.target.value })} /></label>
    <label>Other names <i>Optional, separated by commas</i><input className="field" value={value.nicknames} maxLength={200} onChange={(e) => set({ ...value, nicknames: e.target.value })} /></label>
    <label>Phone<input className="field" value={value.phone} maxLength={40} autoComplete="tel" onChange={(e) => set({ ...value, phone: e.target.value })} /></label>
    <label>Email<input className="field" value={value.email} maxLength={120} autoComplete="email" onChange={(e) => set({ ...value, email: e.target.value })} /></label>
    <div className="row"><button className="primary" disabled={!value.name.trim()}>{label}</button>{cancel ? <button type="button" className="quiet" onClick={cancel}>Cancel</button> : null}</div>
  </form>;
}

function ContactsView() {
  const tick = useStore((s) => s.contactsTick), { data, error, again } = useLoad(() => part('GET /api/contacts'), [tick]);
  const [neu, setNeu] = useState(blank), [edit, setEdit] = useState<Contact | null>(null), [draft, setDraft] = useState(blank);
  const add = () => { if (!neu.name.trim()) return; void part('POST /api/contacts', { body: body(neu) }).then((r) => { if (!r.ok) return toast(r.why ?? 'That could not be saved.', 'warn'); setNeu(blank()); again(); }, fail); };
  const keep = () => { if (!edit || !draft.name.trim()) return; void part('PATCH /api/contacts/:id', { params: { id: edit.id }, body: body(draft) }).then((r) => { if (!r.ok) return toast(r.why ?? 'That could not be saved.', 'warn'); setEdit(null); again(); }, fail); };
  return <Page title="Contacts" sub="People you save here, on this computer only. Jarvis uses a contact only when exactly one person fits. Sending still asks you first. Pages, mail and WhatsApp cannot add anyone.">
    {error && !data ? <Trouble what="Contacts could not be opened." why={error} retry={again} /> : <>
      {edit ? <Form value={draft} set={setDraft} save={keep} cancel={() => setEdit(null)} label="Save" /> : <Form value={neu} set={setNeu} save={add} label="Add contact" />}
      {!data ? <Loading what="contacts" /> : !data.length ? <Empty title="No contacts yet">Add a person here. Jarvis will not copy names from WhatsApp or from a page.</Empty> : <ul className="list">{data.map((c) => <li key={c.id}><div><b>{c.name}</b><p>{[c.nicknames.join(', '), c.phone, c.email].filter(Boolean).join(' · ') || 'No number or address yet'}</p></div><button className="quiet" onClick={() => { setEdit(c); setDraft(from(c)); }}>Edit</button><Sure sure="Remove" run={() => { void part('DELETE /api/contacts/:id', { params: { id: c.id } }).then(() => { toast('Removed.'); again(); }, fail); }}>Remove</Sure></li>)}</ul>}
    </>}
  </Page>;
}
export default defineView({ id: 'contacts', title: 'Contacts', order: 55, Component: ContactsView, keywords: ['people', 'phone', 'email', 'address book'] });
