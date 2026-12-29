import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, FileText, Microphone, Paperclip, Stop, VideoCamera, X } from '@phosphor-icons/react';
import { takeStill } from '../lib/camera.ts';
import { cameraSwitch } from '../lib/eyes.ts';
import { fail, go, mainProvider, sendMessage, stopTalk, talkOf, toast, useStore, type Picture } from '../lib/store.ts';
import { micButton } from '../lib/voice.ts';

const MAX_SIDE = 1568, MAX_PASTE = 200_000;
async function shrink(f: Blob): Promise<Picture> {
  const img = await createImageBitmap(f), k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close(); return { mediaType: 'image/jpeg', data: c.toDataURL('image/jpeg', .86).split(',')[1]! };
}
const USAGE = 'https://chatgpt.com/settings/usage';
/** Which model answers, and plainly when its limit is reached. */
export function Using() {
  const p = useStore(mainProvider), next = useStore((s) => (p?.limit ? s.providers?.filter((x) => x.enabled && x.id !== p.id && x.state === 'ready' && !x.limit).sort((a, b) => a.order - b.order)[0]?.label : undefined)); if (!p) return null; const plan = p.kind === 'chatgpt-plan';
  if (p.limit) return <div className="using limit" role="status"><p><b>{plan ? 'ChatGPT limit reached.' : `The credit at ${p.label} is used up.`}</b> {next ? `${next} answers for now.` : 'Your questions still try. Agents and background work wait.'}</p><a href={p.limit.link?.url ?? (plan ? USAGE : undefined)} target="_blank" rel="noreferrer noopener">{p.limit.link?.label ?? 'See your usage'}</a>{next ? null : <button type="button" className="link" onClick={() => go('settings', 'accounts')}>Add another provider</button>}</div>;
  return <div className="using"><p>Using {plan ? 'ChatGPT plan' : p.label}</p>{plan ? <a href={USAGE} target="_blank" rel="noreferrer noopener">Manage usage</a> : null}</div>;
}
export function Composer() {
  const [text, setText] = useState(''), [images, setImages] = useState<Picture[]>([]), [pasted, setPasted] = useState<string[]>([]), [drag, setDrag] = useState(false), [shooting, setShooting] = useState(false), box = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), shot = useRef<AbortController | null>(null);
  const live = useStore((s) => { const t = s.talks[s.conversationId]?.turns.at(-1); return !!t && t.status !== 'ended'; }), open = useStore((s) => s.conn === 'open'), v = useStore((s) => s.voice), here = useStore((s) => s.voiceHere), private_ = useStore((s) => s.incognito), seeing = useStore((s) => s.camera);
  const listening = v?.state === 'listening' || v?.state === 'hearing', empty = !text.trim() && !images.length && !pasted.length;
  const add = async (files: Iterable<File>) => {
    for (const f of files) try {
      if (f.type.startsWith('image/')) { const p = await shrink(f); setImages((x) => { if (x.length >= 6) { toast('Six pictures at a time is the most.', 'warn'); return x; } return [...x, p]; }); }
      else if (f.size <= MAX_PASTE && (/^text\//.test(f.type) || /\.(md|txt|csv|json|log|ya?ml|toml|ini|xml|html?|css|[jt]sx?|py|java|cs|cpp|c|h|go|rs|rb|php|sql|sh|ps1|bat)$/i.test(f.name))) { const t = await f.text(); if (t.includes('\0')) throw new Error(); setPasted((x) => [...x, `File ${f.name}:\n${t}`].slice(0, 10)); }
      else toast(f.size > MAX_PASTE ? `"${f.name}" is too big to paste in. Ask Jarvis to read it from its folder.` : `Jarvis can take pictures and text files here, not "${f.name}".`, 'warn');
    } catch { toast(`"${f.name}" could not be read.`, 'warn'); }
  };
  const photo = async () => {
    if (shot.current) return; if (images.length >= 6) { toast('Six pictures at a time is the most.', 'warn'); return; }
    const ctl = new AbortController(); shot.current = ctl; setShooting(true);
    try { const blob = await takeStill(ctl.signal); if (!ctl.signal.aborted) await add([new File([blob], 'camera.jpg', { type: 'image/jpeg' })]); }
    catch (e) { fail(e); }
    finally { if (shot.current === ctl) shot.current = null; setShooting(false); }
  };
  const send = () => { if (empty) return; if (sendMessage({ text: text.trim(), images, pasted, incognito: private_ })) { setText(''); setImages([]); setPasted([]); go('talk'); /* the answer is shown there */ } };
  useEffect(() => { // Space talks when you are not typing somewhere
    const f = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (e.code === 'Space' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && here && !t.closest('input,textarea,select,button,a,pre,[contenteditable],[tabindex],[role=dialog]')) { e.preventDefault(); void micButton(); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [here]);
  useEffect(() => () => shot.current?.abort(), []);
  return <form className={'composer' + (drag ? ' drag' : '')} onSubmit={(e) => { e.preventDefault(); send(); }} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void add(e.dataTransfer.files); }}>
    {shooting ? <p className="cam-on" role="status">Camera on. Taking one photo.</p> : null}
    {images.length || pasted.length ? <ul className="bits">{images.map((p, i) => <li key={'i' + i}><img src={`data:${p.mediaType};base64,${p.data}`} alt={`Picture ${i + 1}`} /><button type="button" aria-label={`Remove picture ${i + 1}`} onClick={() => setImages(images.filter((_, k) => k !== i))}><X size={12} /></button></li>)}
      {pasted.map((t, i) => <li key={'p' + i} className="paste" title={t.slice(0, 600)}><FileText size={16} /><span>{t.startsWith('File ') ? t.slice(5, t.indexOf(':\n')) : 'Pasted text'}<small>{t.split('\n').length} lines</small></span><button type="button" aria-label="Remove this text" onClick={() => setPasted(pasted.filter((_, k) => k !== i))}><X size={12} /></button></li>)}</ul> : null}
    <div className="composer-row">
      {here ? <button type="button" className="mic" aria-pressed={listening} disabled={!open} aria-label={listening ? 'Stop listening' : v?.state === 'speaking' ? 'Stop speaking' : 'Talk to Jarvis'} title={listening ? 'Stop listening' : 'Talk (Space)'} onClick={() => void micButton()}><Microphone size={20} weight={listening ? 'fill' : 'regular'} /></button> : null}
      <button type="button" className="attach" aria-label="Add a picture or text file" title="Add a picture or text file" onClick={() => file.current?.click()}><Paperclip size={19} /></button><input ref={file} type="file" multiple hidden onChange={(e) => { void add(Array.from(e.target.files ?? [])).catch(fail); e.target.value = ''; }} />
      <button type="button" className="cam" id="take-photo" aria-busy={shooting} disabled={shooting} aria-label="Take a photo" title="Take a photo. The camera turns off after." onClick={() => void photo()}><Camera size={19} /></button>
      <button type="button" className="eyes" aria-pressed={seeing} aria-label={seeing ? 'Turn the camera off' : 'Let Jarvis see through the camera'} title={seeing ? 'Turn the camera off' : 'Let Jarvis see. The camera stays on until you turn it off.'} onClick={() => void cameraSwitch().catch(fail)}><VideoCamera size={19} weight={seeing ? 'fill' : 'regular'} /></button>
      <textarea ref={box} rows={1} value={text} maxLength={100_000} placeholder={open ? (private_ ? 'Nothing here is remembered' : innerWidth < 760 ? 'Ask Jarvis anything' : 'Ask anything, or tell Jarvis what to do') : 'Waiting for Jarvis to come back'} aria-label="Message Jarvis" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } else if (e.key === 'ArrowUp' && !text) { const last = talkOf(useStore.getState().conversationId).messages.findLast((m) => m.role === 'user'); if (last) { e.preventDefault(); setText(last.text); } } else if (e.key === 'Escape' && live) stopTalk(); }}
        onPaste={(e) => { const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); void add(fs); return; } const t = e.clipboardData.getData('text/plain'); if (t.length > 400 || t.trim().split('\n').length > 3) { e.preventDefault(); if (t.length > MAX_PASTE) toast('That is too long to paste. Save it as a file and ask Jarvis to read it.', 'warn'); else setPasted((x) => [...x, t].slice(0, 10)); } }} />
      {live && empty ? <button type="button" className="send stop-turn" aria-label="Stop this answer" title="Stop this answer (Esc)" onClick={() => stopTalk()}><Stop size={16} weight="fill" /></button> : <button className="send" aria-label="Send" disabled={empty || !open}><ArrowUp size={18} weight="bold" /></button>}
    </div></form>;
}
