import { useEffect, useState } from 'react';
import type { Health } from '../../../../shared/index.ts';
import { api, link } from '../../lib/link.ts';
import { defineView } from '../../lib/define-view.ts';

function Status() {
  const [list, setList] = useState<Health[]>([]);
  useEffect(() => { void api('GET /api/health').then(setList); return link.on('health', (e) => setList((l) => [...l.filter((h) => h.part !== e.health.part), e.health])); }, []);
  return <dl>{list.map((h) => <div key={h.part}><dt>{h.label}: {h.status === 'ok' ? 'ready' : h.status.replace('-', ' ')}</dt><dd>{h.detail} {h.fix}</dd></div>)}</dl>;
}
export default defineView({ id: 'status', title: 'Status', order: 90, Component: Status, keywords: ['health', 'diagnostics'] });
