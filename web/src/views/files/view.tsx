import { useState } from 'react';
import { defineView } from '../../lib/define-view.ts';
import { fail, part } from '../../lib/store.ts';
import { Empty, Loading, Page, Trouble, useLoad } from '../../parts/ui.tsx';

type Hit = { path: string; size: string; changed: string };
type Found = { files: Hit[]; found: number; how: string; ms: number; note?: string };
type Tidy = { folder: string; moves: { from: string; to: string; group: string }[]; left: string[]; note: string };

function FilesView() {
  const [q, setQ] = useState(''), [asked, setAsked] = useState(''), [found, setFound] = useState<Found | null>(null), [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const tidy = useLoad(() => part('GET /api/files/tidy'), []);
  const look = () => {
    const name = q.trim(); if (!name) return; setBusy(true); setWhy(''); setAsked(name);
    void part('GET /api/files/find', { query: { name, max: '30' } }).then((r) => { setFound(r); setBusy(false); }, (e: unknown) => { setBusy(false); setWhy(e instanceof Error ? e.message : String(e)); fail(e); });
  };
  return <Page title="Files" sub="Find a file by name in your usual folders: Desktop, Documents, Downloads, Pictures, Music and Videos. A tidy of Downloads is only shown here. Jarvis asks before it moves anything, keeps Undo, and never deletes. Pages, mail and the screen cannot start a tidy.">
    <form className="add-line two" onSubmit={(e) => { e.preventDefault(); look(); }}>
      <input className="field" type="search" placeholder="Words in the file name" aria-label="Find files by name" value={q} onChange={(e) => setQ(e.target.value)} />
      <button className="primary" disabled={!q.trim() || busy}>Find</button>
    </form>
    {why ? <Trouble what="The search could not run." why={why} retry={look} /> : null}
    {busy ? <Loading what="files" /> : found ? (found.files.length ? <><p className="muted">{found.found} found in {found.ms} ms, using {found.how === 'windows' ? 'Windows Search' : found.how === 'index' ? 'the name list' : 'a walk of your folders'}.</p><ul className="list">{found.files.map((f) => <li key={f.path}><div><b className="plain">{f.path.split(/[\\/]/).at(-1)}</b><p className="mono">{f.path}</p><p>{f.size} · {f.changed}</p></div></li>)}</ul></> : <Empty title="Nothing found">{asked ? `No file name matches "${asked}".` : 'Type a name.'}</Empty>) : <Empty title="Find a file">Type part of the name. Search stays inside the folders Jarvis may use.</Empty>}
    <h3>Downloads tidy</h3>
    {tidy.error && !tidy.data ? <Trouble what="Downloads could not be looked at." why={tidy.error} retry={tidy.again} /> : !tidy.data ? <Loading what="Downloads" /> : <>
      <p className="muted">{tidy.data.note}</p>
      {tidy.data.moves.length ? <ul className="list">{tidy.data.moves.map((m) => <li key={m.from}><div><b>{m.from.split(/[\\/]/).at(-1)}</b><p>Would go to {m.group}</p><p className="mono">{m.to}</p></div></li>)}</ul> : <Empty title="Nothing to tidy">{tidy.data.folder ? 'No loose files in Downloads. Folders and programs stay where they are.' : tidy.data.note}</Empty>}
      {tidy.data.left.length ? <p className="muted">Left in place: {tidy.data.left.slice(0, 12).join(', ')}{tidy.data.left.length > 12 ? '…' : ''}</p> : null}
      <p className="muted">To tidy, say so in Talk. Jarvis shows every move and asks first. Undo puts the files back.</p>
    </>}
  </Page>;
}
export default defineView({ id: 'files', title: 'Files', order: 56, Component: FilesView, keywords: ['find', 'search', 'downloads', 'tidy', 'folder'] });
