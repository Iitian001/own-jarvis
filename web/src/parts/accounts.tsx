/** Signing in with ChatGPT and adding other providers. Used by Settings and by the first-run setup. */
import { useEffect, useState } from 'react';
import type { ProviderInfo, ProviderKind, ProviderTest } from '../../../shared/index.ts';
import { inApp } from '../lib/app.ts';
import { num, when } from '../lib/format.ts';
import { fail, loadBrains, part, saveSettings, toast, useStore } from '../lib/store.ts';
import { Fold, Sure, Switch, Trouble } from './ui.tsx';

export function ChatGpt() {
  const auth = useStore((s) => s.auth), known = useStore((s) => s.brainKnown), [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  useEffect(() => { if (auth?.signedIn) { setUrl(''); setWhy(''); } }, [auth?.signedIn, auth?.account]);
  const start = async (another = false) => { // the tab opens at once, inside the click, or the browser would block it; the Jarvis program has no tabs and gives the address to the owner's normal browser
    setBusy(true); setWhy(''); const tab = inApp ? null : window.open('about:blank', '_blank');
    try { const r = await part('POST /api/auth/login', { body: another ? { another } : {} }); setUrl(r.url); if (inApp) window.open(r.url, '_blank', 'noopener'); if (tab) { tab.opener = null; tab.location.href = r.url; } } catch (e) { tab?.close(); setWhy((e as Error).message); } finally { setBusy(false); } };
  if (known && !auth) return <Trouble what="Sign-in is not available in this copy of Jarvis." why="You can still add another provider below." />;
  if (auth?.signedIn && !url) return <div className="account"><div><b>ChatGPT</b><p>Signed in{auth.account ? ` as ${auth.account}` : ''}{auth.plan ? `, ${auth.plan} plan` : ''}.{auth.note ? ` ${auth.note}` : ''}</p></div><span className="tag ok">In use</span><button className="quiet" disabled={busy} onClick={() => void start(true)}>Use another account</button><Sure sure="Sign out" run={() => { void part('POST /api/auth/logout').then(loadBrains, fail); }}>Sign out</Sure></div>;
  const waiting = !!url || !!auth?.pending;
  return <div className="account"><div><b>ChatGPT</b><p>{waiting ? 'Finish signing in on the OpenAI page that opened. This page notices by itself.' : 'Use the ChatGPT plan you already pay for. You sign in on OpenAI\u2019s own page; Jarvis never sees your password.'}{!waiting && auth?.note ? ` ${auth.note}` : ''}</p>{why ? <p className="bad" role="alert">{why}</p> : null}</div>
    {waiting ? <>{url ? <a className="button" href={url} target="_blank" rel="noreferrer noopener">Open it again</a> : null}<button className="quiet" onClick={() => { setUrl(''); void part('POST /api/auth/cancel').then(loadBrains, () => {}); }}>Cancel</button></> : <button className="primary" disabled={busy} onClick={() => void start()}>Continue with ChatGPT</button>}</div>;
}

type Preset = { id: string; label: string; kind: ProviderKind; url: string; key: 'needed' | 'optional'; hint?: string };
const PRESETS: Preset[] = [
  { id: 'openai', label: 'OpenAI (API key)', kind: 'openai-responses', url: 'https://api.openai.com/v1', key: 'needed' }, { id: 'anthropic', label: 'Anthropic', kind: 'anthropic', url: 'https://api.anthropic.com/v1', key: 'needed' }, { id: 'google', label: 'Google Gemini', kind: 'google', url: 'https://generativelanguage.googleapis.com/v1beta', key: 'needed' },
  { id: 'openrouter', label: 'OpenRouter', kind: 'openai-chat', url: 'https://openrouter.ai/api/v1', key: 'needed' }, { id: 'groq', label: 'Groq', kind: 'openai-chat', url: 'https://api.groq.com/openai/v1', key: 'needed' }, { id: 'deepseek', label: 'DeepSeek', kind: 'openai-chat', url: 'https://api.deepseek.com/v1', key: 'needed' }, { id: 'mistral', label: 'Mistral', kind: 'openai-chat', url: 'https://api.mistral.ai/v1', key: 'needed' },
  { id: 'ollama', label: 'Ollama (on this computer)', kind: 'openai-chat', url: 'http://127.0.0.1:11434/v1', key: 'optional', hint: 'Start Ollama first. It needs no key.' }, { id: 'lmstudio', label: 'LM Studio (on this computer)', kind: 'openai-chat', url: 'http://127.0.0.1:1234/v1', key: 'optional', hint: 'Turn on the local server in LM Studio first. It needs no key.' },
  { id: 'other', label: 'Something else', kind: 'openai-chat', url: '', key: 'optional', hint: 'Any service that says it is "OpenAI compatible".' },
];
const ROLE = { fast: 'Voice and small things', quick: 'Everyday typed chat', smart: 'Making things: slides, texts, pictures', build: 'Blender and 3D', vision: 'Looking at pictures', swarm: 'Agents' };
/** Which model answers quickly and which one does hard work. The list comes from the provider itself. */
function Models({ p, models, saved }: { p: ProviderInfo; models: string[]; saved(): void }) {
  const [v, set] = useState(p.models), id = `m-${p.id}`; useEffect(() => set(p.models), [JSON.stringify(p.models)]); // eslint-disable-line
  const dirty = (['fast', 'quick', 'smart', 'build', 'vision', 'swarm'] as const).some((t) => (v[t] ?? '') !== (p.models[t] ?? ''));
  return <form className="models" onSubmit={(e) => { e.preventDefault(); void part('PATCH /api/providers/:id', { params: { id: p.id }, body: { models: v } }).then(() => { toast('Models saved.'); saved(); }, fail); }}><datalist id={id}>{models.map((m) => <option key={m} value={m} />)}</datalist>
    {(['fast', 'quick', 'smart', 'build', 'vision', 'swarm'] as const).map((t) => <label key={t}>{ROLE[t]}<input className="field mono" list={id} value={v[t] ?? ''} spellCheck={false} placeholder={t === 'vision' ? 'Same as making things' : t === 'swarm' ? 'Same as small things' : t === 'quick' || t === 'build' ? 'Chosen by itself' : models.length ? 'Choose or type a model' : 'Model name'} onChange={(e) => set({ ...v, [t]: e.target.value.trim() || undefined })} /></label>)}
    <button className={dirty ? 'primary' : ''} disabled={!dirty}>Save models</button></form>;
}
const LAMP: Record<ProviderInfo['state'], [string, string]> = { ready: ['Ready', 'ok'], 'signed-out': ['Signed out', 'bad'], untested: ['Not tested', ''], error: ['Does not answer', 'bad'] };
function Provider({ p, first, start }: { p: ProviderInfo; first: boolean; start?: ProviderTest }) {
  const [t, setT] = useState<ProviderTest | undefined>(start), [busy, setBusy] = useState(false), [key, setKey] = useState(''), usage = useStore((s) => Object.values(s.usage).filter((u) => u.providerId === p.id).reduce((n, u) => n + u.today.input + u.today.output, 0));
  const test = () => { setBusy(true); void part('POST /api/providers/:id/test', { params: { id: p.id } }).then((r) => { setT(r); return loadBrains(); }, (e: Error) => setT({ ok: false, message: e.message })).finally(() => setBusy(false)); };
  const patch = (body: Parameters<typeof part<'PATCH /api/providers/:id'>>[1]) => void part('PATCH /api/providers/:id', { params: { id: p.id }, ...body }).then(loadBrains, fail);
  const [word, tone] = LAMP[p.state], plan = p.kind === 'chatgpt-plan';
  return <li className={'provider' + (p.enabled ? '' : ' dim')}><div className="account"><div><b>{p.label}</b><p>{p.baseUrl ?? ''}{p.models.fast || p.models.smart ? `${p.baseUrl ? ', ' : ''}${[...new Set([p.models.fast, p.models.smart].filter(Boolean))].join(' and ')}` : ''}{usage ? `. ${num(usage)} tokens today` : ''}</p>{p.limit ? <p className="bad">{p.limit.kind === 'plan-limit' ? 'ChatGPT limit reached' : 'The credit is used up'}, since {when(p.limit.since)}.{p.limit.link ? <> <a href={p.limit.link.url} target="_blank" rel="noreferrer noopener">{p.limit.link.label}</a></> : null}</p> : p.note ? <p className={p.state === 'ready' ? '' : 'bad'}>{p.note}</p> : null}</div><span className={'tag ' + tone}>{p.enabled ? (first && p.state === 'ready' ? 'In use' : word) : 'Off'}</span><button onClick={test} disabled={busy}>{busy ? 'Testing' : 'Test'}</button></div>
    {t ? <p className={t.ok ? 'ok' : 'bad'} role="status">{t.message}{t.ok && t.ms ? ` (${t.ms} ms)` : ''}</p> : null}{t?.steps?.length ? <ul className="steps">{t.steps.map((x) => <li key={x.step} className={x.ok ? '' : 'bad'}><b>{{ list: 'Models', chat: 'Answer', tools: 'Tools', vision: 'Pictures' }[x.step]}</b> {x.detail}<i className="num">{x.ms} ms</i></li>)}</ul> : null}
    <Fold title="Models and options" open={!!t?.ok && !p.models.fast && !p.models.smart}><Models p={p} models={t?.models ?? p.available?.map((a) => a.id) ?? []} saved={() => void loadBrains()} />{!t?.models && !p.available?.length ? <p className="muted">Press Test to load the list of models.</p> : null}
      {plan ? null : <form className="edit-line" onSubmit={(e) => { e.preventDefault(); if (key) { patch({ body: { key } }); setKey(''); toast('New key saved.'); } }}><label>{p.hasKey ? 'Replace the key' : 'Add a key'}<input className="field mono" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={p.hasKey ? 'A key is saved' : 'No key saved'} /></label><button disabled={!key}>Save key</button></form>}
      <div className="row">{first ? null : <button onClick={() => patch({ body: { order: 0 } })}>Use this one first</button>}<button onClick={() => patch({ body: { enabled: !p.enabled } })}>{p.enabled ? 'Turn off' : 'Turn on'}</button>{plan ? null : <Sure sure="Remove it and its key" run={() => { void part('DELETE /api/providers/:id', { params: { id: p.id } }).then(loadBrains, fail); }}>Remove</Sure>}</div></Fold></li>;
}
export function AddProvider({ added }: { added?(id: string, t: ProviderTest): void }) {
  const [pre, setPre] = useState<Preset>(PRESETS[0]!), [label, setLabel] = useState(''), [url, setUrl] = useState(pre.url), [kind, setKind] = useState<ProviderKind>(pre.kind), [key, setKey] = useState(''), [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const choose = (id: string) => { const p = PRESETS.find((x) => x.id === id)!; setPre(p); setUrl(p.url); setKind(p.kind); setLabel(''); setWhy(''); };
  const save = async () => {
    setBusy(true); setWhy(''); let id = '';
    try { const p = await part('POST /api/providers', { body: { label: label.trim() || (pre.id === 'other' ? new URL(url).hostname : pre.label.replace(/ \(.*/, '')), kind, baseUrl: url.trim(), ...(key ? { key } : {}) } }); id = p.id; const t = await part('POST /api/providers/:id/test', { params: { id } }).catch((e: Error): ProviderTest => ({ ok: false, message: e.message })); await loadBrains(); added?.(id, t); setKey(''); if (!t.ok) setWhy(`Saved, but it did not answer: ${t.message}`); }
    catch (e) { setWhy((e as Error).message.replace(/^Failed to construct 'URL'.*/, 'That address is not complete. It should start with https://')); } finally { setBusy(false); } };
  return <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}><label>Service<select className="field" value={pre.id} onChange={(e) => choose(e.target.value)}>{PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
    {pre.id === 'other' ? <label>Name<input className="field" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder="My provider" /></label> : null}
    <label>Address<input className="field mono" type="url" required value={url} spellCheck={false} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/v1" /></label>
    {pre.id === 'other' ? <label>How it talks<select className="field" value={kind} onChange={(e) => setKind(e.target.value as ProviderKind)}><option value="openai-chat">OpenAI chat completions (most services)</option><option value="openai-responses">OpenAI responses</option><option value="anthropic">Anthropic messages</option><option value="google">Google Gemini</option></select></label> : null}
    <label>Key{pre.key === 'optional' ? <i> Optional</i> : null}<input className="field mono" type="password" autoComplete="off" required={pre.key === 'needed'} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Kept on this computer only" /></label>
    {pre.hint ? <p className="muted">{pre.hint}</p> : null}{why ? <p className="bad" role="alert">{why}</p> : null}<div className="row"><button className="primary" disabled={busy || !url.trim() || (pre.key === 'needed' && !key)}>{busy ? 'Testing' : 'Save and test'}</button><span className="muted">Sends one small request.</span></div></form>;
}
export function Providers() {
  const list = useStore((s) => s.providers), [t, setT] = useState<Record<string, ProviderTest>>({}); if (!list) return <Trouble what="Providers are not available right now." retry={() => void loadBrains()} />;
  const sorted = list.filter((p) => p.kind !== 'chatgpt-plan' || p.state !== 'signed-out').sort((a, b) => a.order - b.order), first = sorted.find((p) => p.enabled && p.state === 'ready')?.id;
  return <>{sorted.length ? <ul className="providers">{sorted.map((p) => <Provider key={p.id + (t[p.id] ? 't' : '')} p={p} first={p.id === first} start={t[p.id]} />)}</ul> : null}<Fold title="Add another provider"><AddProvider added={(id, r) => setT((x) => ({ ...x, [id]: r }))} /></Fold></>;
}
/** Private things go to the first provider only, unless the owner says yes to another one here. */
export function Privacy() {
  const list = useStore((s) => s.providers), ids = useStore((s) => s.settings!.brain.privateProviders), all = [...(list ?? [])].filter((p) => p.enabled && (p.kind !== 'chatgpt-plan' || p.state !== 'signed-out')).sort((a, b) => a.order - b.order), [first, ...rest] = all; if (!first) return null;
  return <><h3>Who may see private things</h3><p className="muted">Your files, mail, calendar, memory and what is on your screen. A provider that is off here only gets work with nothing private in it.</p>
    <ul className="facts"><li><span>{first.label}</span><b>Yes, it is your first one</b></li></ul>{rest.map((p) => <Switch key={p.id} label={p.label} hint={p.baseUrl} on={ids.includes(p.id)} set={(on) => void saveSettings({ brain: { privateProviders: on ? [...ids, p.id] : ids.filter((x) => x !== p.id) } })} />)}</>;
}
