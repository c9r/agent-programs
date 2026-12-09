import { useState } from 'preact/hooks';
import { LIVE, programLead, type Agent, type Project } from '@ap/shared';
import { Badge, Button, Callout, Card, CardBody, Empty, Field, InlineText, Meter, RichText, Select, StatusDot, TextArea, Time } from '../design/index.ts';
import { liveSummary, money, nameOf, post, useFetch, type View } from '../lib/program.ts';
import { AgentLink, AgentRow, ModelBadge } from './bits.tsx';
import { Activity } from './activity.tsx';

/** The charter's purpose: the first paragraph under its "Purpose" heading. */
function purposeOf(charter: string | null): string | null {
  if (!charter) return null;
  const m = charter.match(/##\s*Purpose\s*\n+([\s\S]*?)(\n\n|$)/);
  return m?.[1]?.trim() ?? null;
}

const spentBy = (agents: Agent[]) => agents.reduce((t, a) => t + a.spent, 0);
const liveFirst = (a: Agent, b: Agent) => Number(LIVE.has(b.state)) - Number(LIVE.has(a.state)) || a.createdAt.localeCompare(b.createdAt);

/** A project the program lead proposed, held for the owner's approval. */
function Approval({ p, live, by }: { p: Project; live: boolean; by: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card tone="accent" as="article" label={`Approve ${p.name}`}>
      <CardBody>
        <div class="approval">
          <div class="approval__main">
            <div class="approval__head">
              <h3>{p.name}</h3>
              <Badge tone="accent">Awaiting your approval</Badge>
            </div>
            <RichText class="t-secondary" text={p.purpose} />
            <div class="t-meta">Proposed by <AgentLink name={by} /> · <Time ts={p.createdAt} /> · budget {money(p.budget)}</div>
            {err && <Callout tone="danger" title="The approval didn't go through">{err}</Callout>}
          </div>
          {live && (
            <Button variant="primary" disabled={busy} onClick={async () => {
              setBusy(true);
              const r = await post(`/projects/${encodeURIComponent(p.name)}/approve`, {});
              setErr(r.ok ? null : r.error ?? 'The daemon refused it.');
              setBusy(false);
            }}>{busy ? 'Approving…' : `Approve ${money(p.budget)}`}</Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

/** The owner's first act: brief the program lead and give it a goal. */
function StartLead() {
  const [brief, setBrief] = useState('');
  const [goal, setGoal] = useState('');
  const [model, setModel] = useState('opus');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card as="section" label="Start the program lead">
      <CardBody>
        <div class="start">
          <div>
            <h2>Start the program lead</h2>
            <p class="t-secondary">It works for you from here: it proposes projects for you to approve, and brings you only what the charter reserves to you.</p>
          </div>
          <Field label="Brief" hint="what you want, in your own words">
            <TextArea rows={5} value={brief} onInput={(e) => setBrief((e.target as HTMLTextAreaElement).value)} />
          </Field>
          <Field label="Goal" hint="the condition it works toward until it holds">
            <TextArea rows={2} value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} />
          </Field>
          {err && <Callout tone="danger" title="The program lead didn't start">{err}</Callout>}
          <div class="start__bar">
            <Field label="Model">
              <Select value={model} onChange={(e) => setModel((e.target as HTMLSelectElement).value)}>
                <option value="opus">Opus</option><option value="fable">Fable</option><option value="haiku">Haiku</option>
              </Select>
            </Field>
            <Button variant="primary" disabled={busy || !brief.trim() || !goal.trim()} onClick={async () => {
              setBusy(true);
              const r = await post('/lead', { name: 'lead', brief, goal, model });
              setErr(r.ok ? null : r.error ?? 'The daemon refused it.');
              setBusy(false);
            }}>{busy ? 'Starting…' : 'Start'}</Button>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}

/** The program lead: its state, its goal, and the program's spend. */
function LeadCard({ v, lead }: { v: View; lead: Agent }) {
  const s = v.state;
  const agents = Object.values(s.agents);
  const live = agents.some((a) => LIVE.has(a.state));
  const summary = liveSummary(agents);
  const lastEnd = [...v.events].reverse().find((e) => e.type === 'agent.stopped' || e.type === 'agent.retired');
  const projects = Object.values(s.projects);
  const own = agents.filter((a) => a.project === null && a.id !== lead.id);
  const parts = [
    ...projects.map((p) => [p.name, spentBy(agents.filter((a) => a.project === p.name))] as const),
    ...(own.length ? [['workers outside projects', spentBy(own)] as const] : []),
    [lead.name, lead.spent] as const,
  ];
  const spent = spentBy(agents);
  const budget = s.settings?.budget ?? 0;
  return (
    <Card as="section" label="Program lead">
      <CardBody>
        <div class="lead-head">
          <StatusDot state={lead.state} />
          <AgentLink name={lead.name} />
          <ModelBadge model={lead.model} />
          <span class="t-meta">Program lead · {lead.state}</span>
          <span class="lead-head__end t-meta">
            {summary ?? (lastEnd ? <>Every session ended at <Time ts={lastEnd.ts} format="clock" /></> : 'Every session has ended')}
          </span>
        </div>
        {lead.goal && (
          <div class="lead-goal">
            <div class="t-label">Goal</div>
            <div class="t-prose"><InlineText text={lead.goal} /></div>
          </div>
        )}
      </CardBody>
      <CardBody>
        <Meter
          label="Program spend"
          value={<>{money(spent)} <span class="t-meta">of {money(budget)}</span></>}
          spent={spent}
          given={budget}
          reserve={live ? lead.delegated : 0}
          legend={{ spent: `Spent ${money(spent)}`, reserve: `Handed to ${projects.length ? 'projects and workers' : 'workers'} ${money(lead.delegated)}` }}
        />
        <div class="lead-split t-meta">
          {parts.map(([name, n]) => <span><span class="t-secondary">{name}</span> {money(n)}</span>)}
        </div>
      </CardBody>
    </Card>
  );
}

/** A project: its purpose, its people, and the last thing it said. */
function ProjectCard({ v, p }: { v: View; p: Project }) {
  const s = v.state;
  const agents = Object.values(s.agents).filter((a) => a.project === p.name);
  const leads = agents.filter((a) => a.role === 'project-lead').sort(liveFirst);
  const workers = agents.filter((a) => a.role === 'worker').sort(liveFirst);
  const names = new Set(agents.map((a) => a.name));
  const last = [...s.messages].reverse().find((m) => names.has(m.from));
  return (
    <Card as="article" label={p.name}>
      <CardBody>
        <div class="project">
          <div class="project__head">
            <h3>{p.name}</h3>
            <span class="project__spend t-meta t-num">{money(spentBy(agents))} of {money(p.budget)}</span>
          </div>
          <p class="t-secondary t-small t-clamp-2" title={p.purpose}><InlineText text={p.purpose} /></p>
          {agents.length
            ? <div class="project__people">
                {leads.map((a) => <AgentRow agent={a} role="lead" />)}
                {workers.map((a) => <AgentRow agent={a} />)}
              </div>
            : <p class="t-meta">No agents yet.</p>}
        </div>
      </CardBody>
      {last && (
        <CardBody>
          <div class="project__last">
            <div class="t-meta"><AgentLink name={last.from} /> to {last.to.join(', ')} · <Time ts={last.ts} /></div>
            <p class="t-small t-secondary t-clamp-2"><InlineText text={last.text.split('\n').find((l) => l.trim()) ?? ''} /></p>
          </div>
        </CardBody>
      )}
    </Card>
  );
}

export function Home({ v }: { v: View }) {
  const s = v.state;
  const charter = useFetch<string>(s.seq > 0 ? '/api/repos/program/file?path=CHARTER.md' : null);
  const purpose = purposeOf(charter);
  const lead = programLead(s);
  // A project awaiting approval is shown once, as the approval at the top.
  const all = Object.values(s.projects);
  const pending = all.filter((p) => !p.approvedAt);
  const projects = all.filter((p) => p.approvedAt);
  const own = lead ? Object.values(s.agents).filter((a) => a.project === null && a.id !== lead.id).sort(liveFirst) : [];

  return (
    <div class="page">
      <header class="page-head">
        <h1>{s.settings?.name ?? 'Program'}</h1>
        {purpose && <div class="t-lede"><InlineText text={purpose} /></div>}
      </header>

      {v.live && s.settings && !lead && <section class="section"><StartLead /></section>}

      {pending.length > 0 && (
        <section class="section home-stack" aria-label="Awaiting your approval">
          {pending.map((p) => <Approval p={p} live={v.live} by={nameOf(s, p.createdBy)} />)}
        </section>
      )}

      {lead && <section class="section"><LeadCard v={v} lead={lead} /></section>}

      {(all.length > 0 || !own.length) && (
        <section class="section">
          <div class="section-head">
            <h2>Projects</h2>
            {all.length > 0 && (
              <span class="section-head__aside t-num">
                {projects.length}{pending.length > 0 && ` · ${pending.length} awaiting your approval, above`}
              </span>
            )}
          </div>
          {projects.length
            ? <div class="project-grid">{projects.map((p) => <ProjectCard v={v} p={p} />)}</div>
            : <Card><Empty>{pending.length ? 'None approved yet.' : 'The program lead hasn\u2019t proposed a project yet.'}</Empty></Card>}
        </section>
      )}

      {own.length > 0 && (
        <section class="section">
          <div class="section-head">
            <h2>Workers</h2>
            <span class="section-head__aside">reporting to {lead!.name} directly, outside any project</span>
          </div>
          <Card>
            <ul class="list" role="list">
              {own.map((a) => (
                <li class="list__row own-worker">
                  <AgentRow agent={a} role={a.state} />
                  {a.goal && <p class="own-worker__goal t-small t-secondary t-clamp-2" title={a.goal}><InlineText text={a.goal} /></p>}
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      <section class="section">
        <div class="section-head">
          <h2>Decisions</h2>
          <span class="section-head__aside">what each level decided, newest first</span>
        </div>
        <Card><Activity s={s} events={v.events} limit={12} /></Card>
      </section>
    </div>
  );
}
