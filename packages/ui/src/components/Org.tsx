import { useState } from 'preact/hooks';
import { agentByName, reportsOf, type Agent, type ProgramState } from '@ap/shared';
import { ROLE, STATE_WORD, ago, clock, given, money, nameOf, useFetch, type View } from '../lib/program.ts';
import { AgentLink, Budget, ModelPill, Rich, StateDot } from './bits.tsx';

function Node({ s, a, selected, depth, dim }: { s: ProgramState; a: Agent; selected?: string; depth: number; dim: boolean }) {
  const kids = reportsOf(s, a.id).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  const on = selected === a.name;
  return (
    <div>
      <a href={`#/org/${encodeURIComponent(a.name)}`} class="org-row" style={{
        display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', gap: '10px',
        padding: '8px 12px', textDecoration: 'none', borderRadius: depth > 0 ? '0 8px 8px 0' : '8px',
        background: on ? 'var(--surface)' : undefined, boxShadow: on ? '0 0 0 1px var(--line)' : undefined,
        opacity: dim && (a.state === 'stopped' || a.state === 'retired') ? 0.6 : 1,
        borderLeft: depth > 0 ? '1px solid var(--line)' : undefined, marginLeft: depth > 0 ? `${depth * 22 - 10}px` : undefined,
      }}>
        <span class="row" style={{ minWidth: 0 }}>
          <StateDot state={a.state} />
          <span style={{ fontWeight: 550, whiteSpace: 'nowrap' }}>{a.name}</span>
          <span class="small muted ellipsis">{a.role === 'worker' ? '' : a.role === 'project-lead' ? `leads ${a.project}` : 'program lead'}</span>
        </span>
        <span class="row small">
          <ModelPill model={a.model} />
          <span class="num ink2" style={{ width: '54px', textAlign: 'right' }}>{money(a.spent)}</span>
        </span>
      </a>
      {kids.map((k) => <Node s={s} a={k} selected={selected} depth={depth + 1} dim={dim} />)}
    </div>
  );
}

type Entry =
  | { kind: 'user'; ts: string; text: string; from: string }
  | { kind: 'assistant'; ts: string; text: string }
  | { kind: 'tool'; ts: string; name: string; input: string; result: string | null; isError: boolean };

function Transcript({ name, seq }: { name: string; seq: number }) {
  // Refetch as the program moves, at most every few events.
  const entries = useFetch<Entry[]>(`/api/transcript/${encodeURIComponent(name)}`, Math.floor(seq / 8));
  const [open, setOpen] = useState<Set<number>>(new Set());
  if (!entries) return <div class="empty">Loading…</div>;
  if (!entries.length) return <div class="empty">No transcript on this machine.</div>;
  return (
    <div class="list">
      {entries.map((e, i) => {
        if (e.kind === 'tool') {
          const tool = e.name.replace(/^mcp__program__/, 'program.');
          const isOpen = open.has(i);
          return (
            <div class="item small" key={i} style={{ padding: '6px 16px' }}>
              <button class="row" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', width: '100%', textAlign: 'left' }}
                onClick={() => { const n = new Set(open); isOpen ? n.delete(i) : n.add(i); setOpen(n); }}>
                <span class="muted" style={{ width: '10px' }}>{isOpen ? '▾' : '▸'}</span>
                <code style={{ color: e.isError ? 'var(--bad)' : 'var(--ink-2)' }}>{tool}</code>
                <span class="muted ellipsis grow mono" style={{ fontSize: '11.5px' }}>{e.input.slice(0, 160)}</span>
              </button>
              {isOpen && (
                <div style={{ marginTop: '6px', marginLeft: '18px' }}>
                  <pre class="mono" style={{ whiteSpace: 'pre-wrap', margin: 0, background: 'var(--sunk)', padding: '8px', borderRadius: '6px', fontSize: '11.5px' }}>{e.input}</pre>
                  {e.result !== null && <pre class="mono" style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', padding: '8px', borderRadius: '6px', fontSize: '11.5px', border: '1px solid var(--line)', maxHeight: '260px', overflow: 'auto' }}>{e.result}</pre>}
                </div>
              )}
            </div>
          );
        }
        if (e.kind === 'user') {
          const label = e.from === 'plugin' ? 'Delivered by the program' : e.from === 'goal' ? 'Goal' : e.from === 'system' ? 'System' : 'Brief';
          return (
            <div class="item" key={i} style={{ background: 'var(--sunk)' }}>
              <div class="small muted">{label} · {clock(e.ts)}</div>
              <div class="text small" style={{ marginTop: '2px', maxHeight: '180px', overflow: 'auto' }}>{e.text.replace(/^The program-mod plugin sent a message:\s*/, '').replace(/\n\nThis is how Claude Code surfaces[\s\S]*$/, '')}</div>
            </div>
          );
        }
        return <div class="item" key={i}><div class="text" style={{ lineHeight: 1.55 }}>{e.text}</div></div>;
      })}
    </div>
  );
}

function Panel({ v, a, initial }: { v: View; a: Agent; initial?: string }) {
  const s = v.state;
  const goals = v.events.filter((e) => e.type === 'goal.set' && e.data.id === a.id) as Array<Extract<typeof v.events[number], { type: 'goal.set' }>>;
  const msgs = s.messages.filter((m) => m.from === a.name || m.to.includes(a.name));
  const sup = a.supervisor === 'owner' ? 'owner' : nameOf(s, a.supervisor);
  const reports = reportsOf(s, a.id);
  const [tab, setTab] = useState<'messages' | 'transcript'>(initial === 'transcript' ? 'transcript' : 'messages');
  return (
    <div class="card" style={{ position: 'sticky', top: '24px' }}>
      <div class="card-pad" style={{ borderBottom: '1px solid var(--line)' }}>
        <div class="row">
          <StateDot state={a.state} />
          <h2 class="grow">{a.name}</h2>
          <ModelPill model={a.model} />
        </div>
        <div class="small ink2" style={{ marginTop: '4px' }}>
          {ROLE[a.role]}{a.project ? ` of ${a.project}` : ''} · {STATE_WORD[a.state].toLowerCase()} · reports to <AgentLink name={sup} />
          {reports.length > 0 && <> · leads {reports.map((r, i) => <>{i ? ', ' : ''}<AgentLink name={r.name} /></>)}</>}
        </div>
        {a.url && <div class="small" style={{ marginTop: '6px' }}><a href={a.url} target="_blank" rel="noreferrer">Open its session at claude.ai ↗</a></div>}
        <div style={{ marginTop: '12px' }}><Budget spent={a.spent} given={given(v, a.id)} held={['stopped', 'retired', 'failed'].includes(a.state) ? 0 : a.delegated} /></div>
      </div>
      <div class="card-pad" style={{ borderBottom: '1px solid var(--line)' }}>
        <dl class="kv">
          <dt>Goal</dt>
          <dd>
            {goals.length ? goals.map((g, i) => (
              <div style={{ opacity: i === goals.length - 1 ? 1 : 0.55, marginBottom: '6px' }}>
                <span class="small muted">{nameOf(s, g.actor)} · {clock(g.ts)}{i < goals.length - 1 ? ' · replaced' : ''}</span>
                <div>{g.data.condition}</div>
              </div>
            )) : <span class="muted">None</span>}
          </dd>
          <dt>Brief</dt>
          <dd><details><summary class="small muted" style={{ cursor: 'pointer' }}><Rich text={a.brief.split('\n')[0]!.slice(0, 90)} />…</summary><div class="text small" style={{ marginTop: '6px' }}>{a.brief}</div></details></dd>
          <dt>Started</dt>
          <dd class="small">{ago(a.createdAt)} by {a.supervisor === 'owner' ? 'the owner' : <AgentLink name={sup} />}</dd>
        </dl>
      </div>
      <div class="row" style={{ padding: '8px 12px 0', gap: '4px' }}>
        {(['messages', 'transcript'] as const).map((t) => (
          <button class="btn" style={{ height: '28px', border: 0, background: tab === t ? 'var(--sunk)' : 'transparent' }} onClick={() => setTab(t)}>
            {t === 'messages' ? `Messages · ${msgs.length}` : 'Transcript'}
          </button>
        ))}
      </div>
      <div style={{ maxHeight: '520px', overflowY: 'auto' }}>
        {tab === 'messages' ? (
          msgs.length ? (
            <div class="list">
              {[...msgs].reverse().map((m) => (
                <div class="item small">
                  <div class="muted">{m.from === a.name ? <>to {m.to.join(', ')}</> : <>from {m.from}</>} · {clock(m.ts)}</div>
                  <div style={{ marginTop: '2px' }}><Rich text={m.text} /></div>
                </div>
              ))}
            </div>
          ) : <div class="empty">No messages.</div>
        ) : a.backend === 'cloud' ? (
          <div class="empty">A cloud agent's transcript lives at claude.ai.{a.url && <> <a href={a.url}>Open it ↗</a></>}</div>
        ) : <Transcript name={a.name} seq={s.seq} />}
      </div>
    </div>
  );
}

export function Org({ v, selected, tab }: { v: View; selected?: string; tab?: string }) {
  const s = v.state;
  const roots = Object.values(s.agents).filter((a) => a.supervisor === 'owner');
  // Dim stopped agents only while others run; a finished program reads whole.
  const dim = Object.values(s.agents).some((a) => ['working', 'waiting', 'idle', 'starting'].includes(a.state));
  const chosen = selected ? agentByName(s, selected) : undefined;
  return (
    <div class="page" style={{ maxWidth: '1240px' }}>
      <div class="page-head">
        <div>
          <h1>Org chart</h1>
          <div class="lede">Who started whom, as the platform recorded it. Select an agent for its goal, messages and transcript.</div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: chosen ? 'minmax(360px, 1fr) minmax(420px, 1.25fr)' : '1fr', gap: '20px', alignItems: 'start' }}>
        <div class="card" style={{ padding: '8px' }}>
          <div class="row small muted" style={{ padding: '6px 12px 8px' }}><span class="dot" style={{ background: 'var(--ink)' }} /> owner</div>
          {roots.length ? roots.map((r) => <Node s={s} a={r} selected={selected} depth={0} dim={dim} />) : <div class="empty">No agents yet.</div>}
        </div>
        {chosen && <Panel v={v} a={chosen} initial={tab} key={chosen.id} />}
      </div>
    </div>
  );
}
