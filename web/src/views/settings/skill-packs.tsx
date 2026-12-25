/** Guides that ship with Jarvis. Their text belongs to the program: here they are read, and switched on and off. */
import { useState } from 'react';
import type { PackSkill, SkillPack } from '../../../../shared/index.ts';
import { fail, part, useStore } from '../../lib/store.ts';
import { Fold, Loading, Switch, Trouble, useLoad } from '../../parts/ui.tsx';

function Whole({ name }: { name: string }) {
  const { data, error, again } = useLoad(() => part('GET /api/skill-packs/:name', { params: { name } }), [name]); if (error) return <Trouble what="The text could not be loaded." why={error} retry={again} />; if (!data) return <Loading what="the text" />;
  return <><pre className="args">{data.body}</pre>{data.parts.map((p) => <Fold key={p.name} title={p.name} note={p.about}><pre className="args">{p.text}</pre></Fold>)}</>;
}
function One({ s, pack, set }: { s: PackSkill; pack: SkillPack; set(name: string, on: boolean): void }) {
  return <li className="skill"><div><Switch label={s.title} hint={s.description} on={s.on} set={(on) => set(s.name, on)} /><p className="say">Say: <q>{s.example}</q></p>{s.own ? <p>A skill of your own with this name is used instead.</p> : null}{!pack.on ? <p className="muted">Off with the whole group. Switching it on leaves the others off.</p> : null}
    <Fold title="More"><p>You get: {s.gives}</p><p>Tools it may ask for: {s.tools.join(', ') || 'none'}. Each use is checked as always, and asks you when needed.</p>
      <p>Licence: {s.licence}. {s.changed}</p>{!s.sources.length ? <p>Written for Jarvis, not taken from another text.</p> : null}<ul>{s.sources.map((x) => <li key={x.name}>Based on <a href={`${x.url}/tree/${x.commit}`} target="_blank" rel="noreferrer noopener">{x.name}</a> ({x.by}, {x.licence}), version {x.commit.slice(0, 7)}</li>)}</ul></Fold>
    <Fold title="Read it" note={s.parts.length ? `${s.parts.length} further parts` : undefined}><Whole name={s.name} /></Fold></div></li>;
}
export function SkillPacks() {
  const tick = useStore((x) => x.skillsTick), { data, error, again } = useLoad(() => part('GET /api/skill-packs'), [tick]), [busy, setBusy] = useState(false); if (error && !data) return <Trouble what="The ready-made skills are not available." why={error} retry={again} />; if (!data) return <Loading what="skills" />;
  const set = (name: string, on: boolean) => { if (busy) return; setBusy(true); void part('PATCH /api/skill-packs/:name', { params: { name }, body: { on } }).then(again, fail).finally(() => setBusy(false)); };
  return <><h3>Ready-made skills</h3><p className="lead">Guides for bigger jobs. Jarvis takes the one that fits, or the one you name. They only say how to work: sending, buying, deleting and commands still ask you.</p>
    {data.filter((p) => p.skills.length).map((p) => <section key={p.id} className="skill-pack"><Switch label={p.title} hint={`For ${p.about}.`} on={p.on} set={(on) => set(p.id, on)} /><Fold title={`${p.title} skills`} note={`${p.skills.filter((s) => s.on).length} of ${p.skills.length} on`}><ul className="list">{p.skills.map((s) => <One key={s.name} s={s} pack={p} set={set} />)}</ul></Fold></section>)}</>;
}
