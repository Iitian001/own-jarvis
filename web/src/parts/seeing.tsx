import { VideoCameraSlash } from '@phosphor-icons/react';
import { useEffect, useRef } from 'react';
import { cameraOff, liveVideo } from '../lib/eyes.ts';
import { useStore } from '../lib/store.ts';

/** As long as the camera is on, the owner sees what Jarvis sees, a red sign, and the button that ends it. On every page. */
export function Seeing() {
  const on = useStore((s) => s.camera), v = useRef<HTMLVideoElement>(null); useEffect(() => { const el = v.current; if (!on || !el) return; el.srcObject = liveVideo(); void el.play().catch(() => {}); return () => { el.srcObject = null; }; }, [on]);
  return on ? <section className="seeing" aria-label="Camera"><video ref={v} muted playsInline aria-label="What the camera sees" /><p role="status"><i aria-hidden />Camera on</p><button type="button" onClick={() => cameraOff()}><VideoCameraSlash size={16} />Turn off</button></section> : null;
}
