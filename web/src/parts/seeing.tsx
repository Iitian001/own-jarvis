import { HandWaving, VideoCameraSlash } from '@phosphor-icons/react';
import { useEffect, useRef } from 'react';
import { cameraOff, handsSwitch, liveVideo } from '../lib/eyes.ts';
import { onHand } from '../lib/hands.ts';
import { useStore } from '../lib/store.ts';

const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]], SAY = { open: 'Hand up', two: 'Two fingers: scroll', pinch: 'Pinched: pull to move the window', none: '' };
/** The hand as Jarvis sees it, drawn over the live picture. Drawn here directly and not through React: it comes ten times a second. */
function Hand() {
  const c = useRef<HTMLCanvasElement>(null), p = useRef<HTMLParagraphElement>(null), signed = useStore((s) => s.signed);
  useEffect(() => onHand(({ hand, pose, ms, n }) => {
    if (p.current) { p.current.textContent = SAY[pose]; p.current.dataset.speed = `${n ?? 0} ${ms ?? 0}`; } const el = c.current; if (!el) return; const r = devicePixelRatio, w = el.clientWidth, h = el.clientHeight; if (el.width !== Math.round(w * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r); } const g = el.getContext('2d')!; g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); if (!hand) return;
    g.strokeStyle = g.fillStyle = pose === 'none' ? 'rgba(255,255,255,.55)' : '#fff'; g.lineWidth = pose === 'none' ? 1.2 : 2.2; g.lineCap = g.lineJoin = 'round'; const at = (i: number): [number, number] => [hand[i]![0] * w, hand[i]![1] * h];
    for (const b of BONES) { g.beginPath(); b.forEach((i, n) => (n ? g.lineTo(...at(i)) : g.moveTo(...at(i)))); g.stroke(); } for (const i of [4, 8, 12, 16, 20]) { g.beginPath(); g.arc(...at(i), pose === 'none' ? 2 : 3.4, 0, 7); g.fill(); }
  }), []);
  return <><canvas ref={c} aria-hidden /><p className="pose" ref={p} aria-hidden />{signed ? <p className="made" data-ok={signed.ok} key={signed.at} role="status">{signed.text}</p> : null}</>;
}
/** As long as the camera is on, the owner sees what Jarvis sees, a red sign, and the button that ends it. On every page. The picture is turned as in a mirror, so a hand moves the way it moves. */
export function Seeing() {
  const on = useStore((s) => s.camera), hands = useStore((s) => s.hands), v = useRef<HTMLVideoElement>(null); useEffect(() => { const el = v.current; if (!on || !el) return; el.srcObject = liveVideo(); void el.play().catch(() => {}); return () => { el.srcObject = null; }; }, [on]);
  return on ? <section className="seeing" aria-label="Camera"><div className="view"><video ref={v} muted playsInline aria-label="What the camera sees" />{hands === 'on' ? <Hand /> : null}</div><p role="status" className="sign"><i aria-hidden />Camera on</p><div className="do"><button type="button" aria-pressed={!!hands} aria-busy={hands === 'soon'} title={hands ? 'Stop reading my hand signs' : 'Control the laptop with your hand: hold it up to play or pause, swipe for the next page, two fingers to scroll, pinch and pull to move a window'} onClick={handsSwitch}><HandWaving size={16} />{hands === 'soon' ? 'Getting ready' : hands ? 'Hand signs on' : 'Hand signs'}</button><button type="button" onClick={() => cameraOff()}><VideoCameraSlash size={16} />Turn off</button></div></section> : null;
}
