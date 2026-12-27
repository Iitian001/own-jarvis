import { part, saveSettings, useStore } from '../../lib/store.ts';
import { Pick, Switch, useLoad } from '../../parts/ui.tsx';

/** Who picks a command or a button when no rule knows the sentence. Word matching of commands is on by itself; the two models are programs the owner starts (docs/research/pick.md). */
export function Picker() {
  const { way, buttons, jevPort, localPort } = useStore((x) => x.settings!.pick), { data, again } = useLoad(() => part('GET /api/pick'), [way, jevPort, localPort]), model = way === 'jev' || way === 'local', port = way === 'jev' ? jevPort : localPort;
  return <><Pick label="When no rule knows a sentence" hint="Who picks a command or a button that exists, before the big model is asked. You hear what it was taken as. It never sends, buys, deletes or closes anything." value={way} set={(to) => void saveSettings({ pick: { way: to } })} options={[['off', 'Off: ask the big model'], ['words', 'Word matching, no model'], ['jev', 'Model like Jev'], ['local', 'Small chat model']]} />
    {way === 'off' ? null : <Switch label="Also for buttons" hint="For &quot;press the gear&quot;. On a web page an unknown button still asks you first." on={buttons} set={(to) => void saveSettings({ pick: { buttons: to } })} />}
    {model && data?.way === way ? <p className="muted" role="status"><b className={data.answers ? 'ok' : 'bad'}>{data.answers ? `The local server answers (port ${port}).` : `Nothing answers at port ${port}. Jarvis works as if this were off. How to start it: docs/research/pick.md.`}</b>{data.asked ? ` Last pick ${((data.lastMs ?? 0) / 1000).toFixed(2)} s, middle ${((data.medianMs ?? 0) / 1000).toFixed(2)} s; ${data.picked} of ${data.asked} picked, ${data.slow} without an answer in time.` : ''}{data.resting ? ' It was too slow, so it rests for five minutes.' : ''} <button className="link" onClick={again}>Look again</button></p> : null}</>;
}
