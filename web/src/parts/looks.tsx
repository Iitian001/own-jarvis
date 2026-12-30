import { useEffect, useRef } from 'react';
import { SHAPE_IDS, SHAPES, type ShapeId } from '../../../shared/index.ts';
import { saveSettings, themeNow, useStore } from '../lib/store.ts';

/** A small still picture of one figure, from the same points as the real one. The code for it comes only when somebody looks at this list. */
function Small({ id }: { id: ShapeId }) {
  const cv = useRef<HTMLCanvasElement>(null), theme = useStore(themeNow);
  useEffect(() => { let gone = false; void import('../core/small.ts').then((m) => { if (!gone && cv.current) m.drawSmall(cv.current, id); }).catch(() => {}); return () => { gone = true; }; }, [id, theme]);
  return <canvas ref={cv} aria-hidden />;
}
/** What Jarvis looks like. One click and he changes; the big picture shows it at once. */
export function Looks({ about = true }: { about?: boolean }) {
  const now = useStore((s) => s.settings?.look.shape ?? 'brain');
  return <div className="choices looks" role="radiogroup" aria-label="What Jarvis looks like">{SHAPE_IDS.map((id) => <button type="button" key={id} role="radio" aria-checked={now === id} title={SHAPES[id].about} onClick={() => void saveSettings({ look: { shape: id } })}><Small id={id} /><b>{SHAPES[id].name}</b>{about ? <span>{SHAPES[id].about}</span> : null}</button>)}</div>;
}
