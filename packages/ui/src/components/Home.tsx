import { useState } from 'preact/hooks';
import { LIVE, programLead, type Agent, type Project } from '@ap/shared';
import { ago, money, nameOf, post, useFetch, type View } from '../lib/program.ts';
import { AgentLink, Budget, ModelPill, Rich, StateDot } from './bits.tsx';
import { Activity } from './activity.tsx';

/** The charter's purpose: the first paragraph under its "Purpose" heading. */
function purposeOf(charter: string | null): string | null {
  if (!charter) return null;
  const m = charter.match(/##\s*Purpose\s*\n+([\s\S]*?)(\n\n|$)/);
  return m?.[1]?.trim() ?? null;
}

function Approve({ p, live, by }: { p: Project; live: boolean; by: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div class="card card-pad row" style={{ alignItems: 'flex-start', gap: '16px', borderColor: 'var(--accent-line)' }}>
      <div class="grow">
        <div class="row"><h3>{p.name}</h3><span class="pill warn">Awaiting your approval</span></div>
        <div class="ink2" style={{ marginTop: '6px' }}><Rich text={p.purpose} /></div>
        <div class="small muted" style={{ marginTop: '6px' }}>Proposed by <AgentLink name={by} /> {ago(p.createdAt)} · budget {money(p.budget)}</div>
        {err && <div class="small" style={{ color: 'var(--bad)', marginTop: '6px' }}>{err}</div>}
      </div>
      {live && <button class="btn primary" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await post(`/projects/${encodeURIComponent(p.name)}/approve`, {});
        if (!r.ok) setErr(r.error ?? 'Failed');
        setBusy(false);
      }}>Approve</button>}
    </div>
  );
}

/** The owner's first act: brief the program lead and give it a goal. */
function StartLead() {
  const [brief, setBrief] = useState('');
  const [goal, setGoal] = useState('');
  const [model, setModel] = useState('opus');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const field = { width: '100%', border: '1px solid var(--line-strong)', borderRadius: '8px', padding: '10px 12px', font: 'inherit', background: 'var(--surface)', resize: 'vertical' as const };
  return (
    <div class="section card card-pad" style={{ marginTop: 0 }}>
      <h2>Start the program lead</h2>
      <div class="ink2" style={{ marginTop: '4px' }}>It works for you from here: it proposes projects for you to approve, and brings you only what the charter reserves to you.</div>
      <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <label class="small muted">Brief: what you want, in your own words
          <textarea rows={5} style={{ ...field, marginTop: '4px' }} value={brief} onInput={(e) => setBrief((e.target as HTMLTextAreaElement).value)} />
        </label>
        <label class="small muted">Goal: the condition it works toward until it holds
          <textarea rows={2} style={{ ...field, marginTop: '4px' }} value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} />
        </label>
        <div class="row">
          <label class="small muted row">Model
            <select value={model} onChange={(e) => setModel((e.target as HTMLSelectElement).value)} style={{ ...field, width: 'auto', padding: '6px 8px' }}>
              <option value="opus">Opus</option><option value="fable">Fable</option><option value="haiku">Haiku</option>
            </select>
          </label>
          <span class="grow" />
          {err && <span class="small" style={{ color: 'var(--bad)' }}>{err}</span>}
          <button class="btn primary" disabled={busy || !brief.trim() || !goal.trim()} onClick={async () => {
            setBusy(true);
            const r = await post('/lead', { name: 'lead', brief, goal, model });
            if (!r.ok) setErr(r.error ?? 'Failed');
            setBusy(false);
          }}>{busy ? 'Starting…' : 'Start'}</button>
        </div>
      </div>
    </div>
  );
}

function ProjectCard({ v, p }: { v: View; p: Project }) {
  const s = v.state;
  const agents = Object.values(s.agents).filter((a) => a.project === p.name);
  const lead = agents.filter((a) => a.role === 'project-lead').sort((a, b) => (LIVE.has(b.state) ? 1 : 0) - (LIVE.has(a.state) ? 1 : 0))[0];
  const workers = agents.filter((a) => a.role === 'worker');
  const names = new Set(agents.map((a) => a.name));
  const last = [...s.messages].reverse().find((m) => names.has(m.from));
  const spent = agents.reduce((t, a) => t + a.spent, 0);
  return (
    <div class="card card-pad">
      <div class="row">
        <h3 class="grow">{p.name}</h3>
        {!p.approvedAt && <span class="pill warn">Pending</span>}
        <span class="small ink2 num">{money(spent)} of {money(p.budget)}</span>
      </div>
      <div class="ink2 small" style={{ marginTop: '4px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}><Rich text={p.purpose} /></div>
      <div class="row" style={{ marginTop: '12px', gap: '14px', flexWrap: 'wrap' }}>
        {lead ? <span class="row"><StateDot state={lead.state} /><AgentLink name={lead.name} /><ModelPill model={lead.model} /></span> : <span class="small muted">No lead yet</span>}
        {workers.map((w) => <span class="row small"><StateDot state={w.state} /><AgentLink name={w.name} /></span>)}
      </div>
      {last && (
        <div class="small" style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid var(--line)' }}>
          <span class="muted">{last.from} → {last.to.join(', ')} · {ago(last.ts)}</span>
          <div class="ink2 ellipsis" style={{ marginTop: '2px' }}>{last.text.split('\n')[0]}</div>
        </div>
      )}
    </div>
  );
}

export function Home({ v }: { v: View }) {
  const s = v.state;
  const charter = useFetch<string>(s.seq > 0 ? '/api/repos/program/file?path=CHARTER.md' : null);
  const purpose = purposeOf(charter);
  const lead = programLead(s);
  const projects = Object.values(s.projects);
  const pending = projects.filter((p) => !p.approvedAt);
  const agents = Object.values(s.agents);
  const live = agents.filter((a) => LIVE.has(a.state));
  const byState = (st: Agent['state']) => live.filter((a) => a.state === st).length;

  return (
    <div class="page">
      <div class="page-head">
        <div>
          <h1>{s.settings?.name ?? 'Program'}</h1>
          {purpose && <div class="lede prose" style={{ fontSize: '16px' }}><Rich text={purpose} /></div>}
        </div>
      </div>

      {v.live && s.settings && !lead && <StartLead />}

      {pending.length > 0 && (
        <div class="section" style={{ marginTop: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {pending.map((p) => <Approve p={p} live={v.live} by={nameOf(s, p.createdBy)} />)}
        </div>
      )}

      {lead && (
        <div class="section card card-pad">
          <div class="row" style={{ gap: '10px' }}>
            <StateDot state={lead.state} />
            <AgentLink name={lead.name} />
            <ModelPill model={lead.model} />
            <span class="small muted">program lead · {lead.state}</span>
            <span class="grow" />
            <span class="small ink2">{live.length ? `${live.length} live · ${byState('working')} working · ${byState('waiting')} waiting` : 'Every session has ended'}</span>
          </div>
          {lead.goal && <div style={{ marginTop: '10px' }}><span class="small muted">Goal </span><span class="prose" style={{ fontSize: '15px' }}>{lead.goal}</span></div>}
          <div style={{ marginTop: '12px' }}>
            <Budget spent={agents.reduce((t, a) => t + a.spent, 0)} given={s.settings?.budget ?? 0} held={live.length ? lead.delegated : 0} />
          </div>
          <div class="small muted" style={{ marginTop: '6px' }}>
            The program's spend against its budget{live.length ? '; the lighter part is reserved for projects and their agents' : ''}.
            {' '}{Object.values(s.projects).map((p) => `${p.name} ${money(agents.filter((a) => a.project === p.name).reduce((t, a) => t + a.spent, 0))}`).concat(`${lead.name} ${money(lead.spent)}`).join(' · ')}
          </div>
        </div>
      )}

      <div class="section">
        <h2>Projects <span class="aside">{projects.length || 'none yet'}</span></h2>
        {projects.length ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '12px' }}>
            {projects.map((p) => <ProjectCard v={v} p={p} />)}
          </div>
        ) : <div class="card empty">The program lead hasn't proposed a project yet.</div>}
      </div>

      <div class="section">
        <h2>Decisions <span class="aside">what each level decided, newest first</span></h2>
        <div class="card"><Activity s={s} events={v.events} limit={14} /></div>
      </div>
    </div>
  );
}
