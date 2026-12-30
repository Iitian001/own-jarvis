import { Command } from 'cmdk';
import { useState } from 'react';
import { X } from '@phosphor-icons/react';
import { SHAPE_IDS, SHAPES } from '../../../shared/index.ts';
import { views } from '../lib/views.ts';
import { cameraSwitch } from '../lib/eyes.ts';
import { fail, go, kill, newConversation, openConversation, release, saveSettings, sendMessage, setMode, setStore, setTalkMode, stopAll, useStore } from '../lib/store.ts';
import { micButton } from '../lib/voice.ts';

const SECTIONS: [string, string][] = [['accounts', 'Models and accounts'], ['you', 'About you'], ['voice', 'Voice'], ['screen', 'Screen control'], ['safety', 'Safety'], ['background', 'Background work'], ['limits', 'Limits and use'], ['look', 'Look and sound'], ['connections', 'Calendar, home and other connections'], ['skills', 'Skills'], ['tools', 'Tools'], ['status', 'Status and health']];
/** Every word that was typed has to begin a word of the entry, or at least stand in one. Letters strewn over an entry are no match: "memory" was found in "Camera on: let Jarvis see". */
const fits = (value: string, search: string, more: string[] = []): number => { const v = value.toLowerCase(), all = `${v} ${more.join(' ').toLowerCase()}`, words = all.split(/[^\p{L}\p{N}]+/u), ask = search.toLowerCase().split(/\s+/).filter(Boolean); if (v.startsWith(search.toLowerCase().trim())) return 1; let s = 1; for (const q of ask) s = Math.min(s, v.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q)) ? .8 : words.some((w) => w.startsWith(q)) ? .6 : all.includes(q) ? .3 : 0); return s; };
export function Palette() {
  const open = useStore((s) => s.palette), [q, setQ] = useState(''), voice = useStore((s) => s.voiceHere), v = useStore((s) => s.voice?.state), safety = useStore((s) => s.safety), talks = useStore((s) => s.conversations), tm = useStore((s) => s.talkMode), cam = useStore((s) => s.camera);
  const close = () => { setStore({ palette: false }); setQ(''); }, run = (f: () => void) => () => { close(); f(); };
  const Item = ({ children, f, words }: { children: string; f: () => void; words?: string[] }) => <Command.Item value={children} keywords={words} onSelect={run(f)}>{children}</Command.Item>;
  return <Command.Dialog open={open} onOpenChange={(o) => (o ? setStore({ palette: true }) : close())} label="Commands" filter={fits}><div className="pal-top"><Command.Input value={q} onValueChange={setQ} placeholder="Type a command, or ask anything" /><button className="icon" aria-label="Close" onClick={close}><X size={16} /></button></div>
    <Command.List>
      <Command.Group heading="Do now">{voice ? <Item f={() => void micButton()} words={['voice', 'microphone', 'listen']}>{v === 'listening' || v === 'hearing' ? 'Stop listening' : v === 'speaking' ? 'Stop speaking' : 'Start listening'}</Item> : null}<Item f={() => document.getElementById('take-photo')?.click()} words={['camera', 'photo', 'picture', 'still']}>Take a photo</Item><Item f={() => void cameraSwitch().catch(fail)} words={['camera', 'live', 'see', 'look', 'eyes', 'video']}>{cam ? 'Camera off' : 'Camera on: let Jarvis see'}</Item><Item f={() => newConversation()} words={['chat']}>New conversation</Item><Item f={() => newConversation(true)} words={['incognito', 'secret']}>New private chat</Item><Item f={() => go('swarm')} words={['agents', 'mission', 'research']}>Start a mission</Item><Item f={() => void stopAll()} words={['cancel', 'halt']}>Stop all work</Item>{safety.halted ? <Item f={release}>Turn Jarvis back on</Item> : <Item f={() => void kill()} words={['kill', 'emergency', 'shut']}>Turn everything off</Item>}</Command.Group>
      <Command.Group heading="Go to">{views.filter((x) => !x.hidden).map((x) => <Item key={x.id} f={() => go(x.id)} words={x.keywords}>{x.title}</Item>)}</Command.Group>
      <Command.Group heading="Safety">{safety.mode !== 'ask' ? <Item f={() => void setMode('ask')}>Careful mode: ask before anything with consequences</Item> : null}{safety.mode !== 'auto' ? <Item f={() => void setMode('auto', 60)} words={['autonomy', 'red']}>Auto mode for 1 hour</Item> : null}{safety.mode !== 'locked' ? <Item f={() => void setMode('locked')}>Look only mode</Item> : null}</Command.Group>
      {tm ? <Command.Group heading="How Jarvis talks">{tm.modes.filter((m) => m.id !== 'red' && m.id !== tm.mode).map((m) => <Item key={m.id} f={() => setTalkMode(m.id as 'calm')} words={['mode', m.about]}>{`Talk mode: ${m.label}`}</Item>)}</Command.Group> : null}
      <Command.Group heading="Theme">{([['halcyon', 'Halcyon'], ['vigil', 'Vigil'], ['crimson', 'Crimson'], ['daylight', 'Daylight']] as const).map(([id, n]) => <Item key={id} f={() => void saveSettings({ look: { theme: id } })} words={['theme', 'colour', 'color', 'look']}>{`Theme: ${n}`}</Item>)}</Command.Group>
      <Command.Group heading="What Jarvis looks like">{SHAPE_IDS.map((id) => <Item key={id} f={() => void saveSettings({ look: { shape: id } })} words={['look', 'shape', 'appearance', ...SHAPES[id].words]}>{`Look: ${SHAPES[id].name}`}</Item>)}</Command.Group>
      <Command.Group heading="Settings">{SECTIONS.map(([id, n]) => <Item key={id} f={() => go('settings', id)} words={['settings', id]}>{`Settings: ${n}`}</Item>)}</Command.Group>
      {q.trim() && talks?.length ? <Command.Group heading="Earlier conversations">{talks.slice(0, 60).map((c) => <Command.Item key={c.id} value={`${c.title} ${c.id}`} onSelect={run(() => openConversation(c.id))}>{c.title || 'Untitled'}</Command.Item>)}</Command.Group> : null}
      {q.trim() ? <Command.Group heading="Ask" forceMount><Command.Item forceMount value={`ask jarvis ${q}`} onSelect={run(() => { go('talk'); sendMessage({ text: q.trim() }); })}>Ask Jarvis: {q}</Command.Item></Command.Group> : null}
    </Command.List></Command.Dialog>;
}
