import { useState } from 'react';
import { barKeys } from '../../../../shared/overlay.ts';
import { fail, part, saveSettings, toast, useStore } from '../../lib/store.ts';
import { Switch, useLoad } from '../../parts/ui.tsx';

const MODS = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'OS']);
/** The keys that are held down, in the spelling of shared/overlay.ts. Undefined while only Ctrl, Alt, Shift or Windows are down. */
const pressed = (e: React.KeyboardEvent): string | undefined => { if (MODS.has(e.key)) return undefined; const k = e.code === 'Space' ? 'Space' : /^Digit\d$/.test(e.code) ? e.code.slice(5) : /^[a-z0-9]$/i.test(e.key) ? e.key : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.key; return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win', k].filter(Boolean).join('+'); };
function Shortcut({ value, hint }: { value: string; hint: string }) {
  const [on, set] = useState(false), [bad, setBad] = useState('');
  return <div className="setting"><div><label htmlFor="bar-keys">Shortcut of the command bar</label><p role="status">{bad || (on ? 'Press the new keys now. Esc keeps the old ones.' : hint)}</p></div>
    <button id="bar-keys" className="mono" onClick={() => { set(true); setBad(''); }} onBlur={() => set(false)} onKeyDown={(e) => {
      if (!on || e.key === 'Tab') return; e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') { setBad(''); return set(false); } const t = pressed(e); if (!t) return;
      const k = barKeys(t); if (!k) return setBad(`${t} cannot be used. Take two of Ctrl, Alt, Shift and Windows and one letter, number, F key or Space. Ctrl+Alt+J, Y and N are used by Jarvis already.`); setBad(''); set(false); if (k !== value) void saveSettings({ overlay: { keys: k } });
    }}>{on ? 'Press keys' : value}</button></div>;
}
/** The command bar and the glass display: native/windows-app/src/top.rs. */
export function OnTop() {
  const s = useStore((x) => x.settings!.overlay), health = useStore((x) => x.health.find((h) => h.part === 'overlay')?.detail), { data } = useLoad(() => part('GET /api/overlay'), [health, s]);
  const open = (): void => { void part('POST /api/overlay/show').then((r) => { if (!r.ok) toast(r.why ?? 'It is not running.', 'warn'); }, fail); };
  return <><p className="lead">Jarvis can be there on top of every program, without opening this window.</p>
    {data && !data.here ? <p className="muted">These are part of the Jarvis window on Windows. It is not running right now; start it with "npm run app". What you choose here is kept.</p> : null}
    <Switch label="Small Jarvis on the desktop" hint="A small living mind that turns into what Jarvis is doing. Click: write. Double click: this window. Drag it anywhere. Right click: more." on={s.pal} set={(pal) => void saveSettings({ overlay: { pal } })} />
    <Switch label="Command bar" hint="A small bar in the middle of the screen. Type a sentence and Jarvis works in the program that was in front." on={s.bar} set={(bar) => void saveSettings({ overlay: { bar } })} />
    {s.bar ? <Shortcut value={s.keys} hint={data?.why || (data?.keys ? `${data.keys} opens it from anywhere, and closes it.` : 'Opens it from anywhere, and closes it.')} /> : null}
    {s.bar && data?.here ? <div className="row"><button onClick={open}>Open the bar now</button></div> : null}
    <Switch label="Glass display" hint="While Jarvis works: what it does, where it is about to click, and its questions, next to the small Jarvis, or in the top right corner without him. Clicks go through it, and only your own mouse or keys can answer." on={s.glass} set={(glass) => void saveSettings({ overlay: { glass } })} />
    <p className="muted">Answer a question there with a click, or Ctrl+Alt+Y for yes and Ctrl+Alt+N for no. Esc twice stops Jarvis. With the glass display off, questions wait in this window.</p></>;
}
