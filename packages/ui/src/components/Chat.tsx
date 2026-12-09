import { useEffect, useRef, useState } from 'preact/hooks';
import { programLead } from '@ap/shared';
import { clock, post, type View } from '../lib/program.ts';
import { ModelPill, Rich, StateDot } from './bits.tsx';

/**
 * The conversation the owner has with the program lead: what the owner said,
 * what the lead sent the owner, and the goals the owner set. The owner's words
 * reach the lead's session as typed; Remote Control is the other way in.
 */
export function Chat({ v }: { v: View }) {
  const s = v.state;
  const lead = programLead(s);
  const [text, setText] = useState('');
  const [asGoal, setAsGoal] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const opening = v.events.find((e) => e.type === 'agent.spawned' && e.actor === 'owner' && lead && e.data.agent.id === lead.id);
  const turns = [
    ...(opening && opening.type === 'agent.spawned' ? [{ ts: opening.ts, mine: true, text: opening.data.agent.brief, goal: false }] : []),
    ...s.messages.filter((m) => (m.from === 'owner' && lead && m.to.includes(lead.name)) || (lead && m.from === lead.name && m.to.includes('owner')))
      .map((m) => ({ ts: m.ts, mine: m.from === 'owner', text: m.text, goal: false })),
    ...v.events.filter((e) => e.type === 'goal.set' && e.actor === 'owner' && lead && e.data.id === lead.id)
      .map((e) => ({ ts: e.ts, mine: true, text: (e as any).data.condition as string, goal: true })),
  ].sort((a, b) => a.ts.localeCompare(b.ts));

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns.length]);

  const send = async () => {
    if (!text.trim()) return;
    const r = asGoal ? await post('/lead/goal', { condition: text }) : await post('/lead/say', { text });
    // Setting a goal is a deliberate act: the box clears after each send, so
    // the next message is a message.
    if (r.ok) { setText(''); setErr(null); setAsGoal(false); } else setErr(r.error ?? 'Failed');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <div style={{ borderBottom: '1px solid var(--line)', background: 'var(--paper)' }}>
        <div class="row" style={{ maxWidth: '780px', margin: '0 auto', padding: '16px 24px', gap: '10px' }}>
          {lead && <StateDot state={lead.state} />}
          <h2 class="grow">{lead ? lead.name : 'Program lead'}</h2>
          {lead && <ModelPill model={lead.model} />}
          {lead?.url && <a class="small" href={lead.url} target="_blank" rel="noreferrer">Open in Remote Control ↗</a>}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ maxWidth: '780px', margin: '0 auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {turns.map((t) => t.goal ? (
            <div class="row small" style={{ alignItems: 'baseline', gap: '8px', padding: '4px 0' }}>
              <span class="pill warn" style={{ flex: 'none' }}>Goal</span>
              <div>
                <div class="ink2">{t.text}</div>
                <div class="muted" style={{ marginTop: '2px' }}>{clock(t.ts)}</div>
              </div>
            </div>
          ) : t.mine ? (
            <div style={{ alignSelf: 'flex-end', maxWidth: '78%', background: 'var(--bubble)', borderRadius: '14px', padding: '10px 14px' }}>
              <div class="text">{t.text}</div>
              <div class="small muted" style={{ marginTop: '4px', textAlign: 'right' }}>{clock(t.ts)}</div>
            </div>
          ) : (
            <div style={{ maxWidth: '92%' }}>
              <div class="prose" style={{ fontSize: '16px' }}><Rich text={t.text} /></div>
              <div class="small muted" style={{ marginTop: '4px' }}>{clock(t.ts)}</div>
            </div>
          ))}
          {!turns.length && <div class="empty">Nothing said yet.</div>}
          <div ref={end} />
        </div>
      </div>
      <div style={{ padding: '0 24px 24px' }}>
        <div class="card" style={{ maxWidth: '780px', margin: '0 auto', padding: '10px 12px', borderRadius: '16px', boxShadow: '0 1px 2px var(--shadow)' }}>
          <textarea
            value={text} disabled={!v.live}
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
            placeholder={v.live ? (asGoal ? 'A new goal for the program lead…' : 'Message the program lead…') : 'This is a recorded run.'}
            rows={2}
            style={{ width: '100%', border: 0, outline: 'none', resize: 'none', background: 'transparent', font: 'inherit', fontSize: '15px' }}
          />
          <div class="row">
            <label class="row small ink2" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={asGoal} disabled={!v.live} onChange={(e) => setAsGoal((e.target as HTMLInputElement).checked)} />
              Set as its goal
            </label>
            <span class="grow" />
            {err && <span class="small" style={{ color: 'var(--bad)' }}>{err}</span>}
            <button class="btn primary" disabled={!v.live || !text.trim()} onClick={send}>Send</button>
          </div>
        </div>
      </div>
    </div>
  );
}
