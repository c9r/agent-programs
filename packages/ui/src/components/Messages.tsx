import { useState } from 'preact/hooks';
import { clock, direction, type View } from '../lib/program.ts';
import { AgentLink, Rich } from './bits.tsx';

const ARROW = { up: '↑', down: '↓', across: '→' } as const;
const WORD = { up: 'Up', down: 'Down', across: 'Across' } as const;

/** Every message the platform carried, with which way it went in the org chart. */
export function Messages({ v }: { v: View }) {
  const s = v.state;
  const [filter, setFilter] = useState<'all' | 'up' | 'down' | 'across'>('all');
  const rows = s.messages.map((m) => ({ m, dir: direction(s, m.from, m.to[0] ?? '') }));
  const shown = rows.filter((r) => filter === 'all' || r.dir === filter);
  const count = (d: string) => rows.filter((r) => r.dir === d).length;
  return (
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Messages</h1>
          <div class="lede">Reports and escalations go up, briefs and notifications come down. Every message the platform carried, oldest first.</div>
        </div>
        <div class="row">
          {(['all', 'up', 'down', 'across'] as const).map((f) => (
            <button class="btn" style={{ background: filter === f ? 'var(--ink)' : undefined, color: filter === f ? 'var(--on-ink)' : undefined, borderColor: filter === f ? 'var(--ink)' : undefined }} onClick={() => setFilter(f)}>
              {f === 'all' ? `All ${rows.length}` : `${ARROW[f]} ${WORD[f]} ${count(f)}`}
            </button>
          ))}
        </div>
      </div>
      <div class="card list">
        {shown.map(({ m, dir }) => (
          <div class="item" style={{ display: 'grid', gridTemplateColumns: '84px 200px 1fr', gap: '14px', alignItems: 'baseline' }}>
            <span class="small muted num">{clock(m.ts)}</span>
            <span class="small">
              <AgentLink name={m.from} /> <span class="muted" title={WORD[dir]}>{ARROW[dir]}</span> {m.to.map((t, i) => <>{i ? ', ' : ''}<AgentLink name={t} /></>)}
            </span>
            <span style={{ lineHeight: 1.5 }}><Rich text={m.text} /></span>
          </div>
        ))}
        {!shown.length && <div class="empty">No messages.</div>}
      </div>
    </div>
  );
}
