import { useContext, useState } from 'preact/hooks';
import { LIVE, branchOf, programLead, type Agent, type Project, type Totals } from '@ap/shared';
import { Badge, Button, Callout, Card, CardBody, ClockContext, Empty, Expandable, Field, InlineText, RichText, Select, StatusDot, TextArea, Time } from '../design/index.ts';
import { liveSummary, money, nameOf, post, useFetch, type View } from '../lib/program.ts';
import { useTranscripts } from '../lib/doing.ts';
import { AgentLink, AgentRow, DoingLine } from './bits.tsx';
import { Activity } from './activity.tsx';

const spentBy = (agents: Agent[]) => agents.reduce((t, a) => t + a.spent, 0);
const liveFirst = (a: Agent, b: Agent) => Number(LIVE.has(b.state)) - Number(LIVE.has(a.state)) || a.createdAt.localeCompare(b.createdAt);

/** A count as people read it at a glance: 2.8M, 605M, 8.1K. */
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const count = (n: number) => compact.format(n);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const modelName = (m: string) => m.replace(/^claude-/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/^\w/, (c) => c.toUpperCase());

/** How much work the program has done: the agents it started and what their model requests used. */
function Scale({ totals }: { totals: Totals }) {
  const { started, models } = totals;
  const agents = started['program-lead'] + started['project-lead'] + started.worker;
  const byModel = Object.entries(models).sort((a, b) => b[1].requests - a[1].requests);
  const sum = (k: 'requests' | 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens') => byModel.reduce((t, [, m]) => t + m[k], 0);
  const input = sum('inputTokens') + sum('cacheReadTokens') + sum('cacheWriteTokens');
  return (
    <dl class="scale" aria-label="Scale of the work">
      <div class="scale__item">
        <dt>Agents started</dt>
        <dd class="scale__value t-num">{agents}</dd>
        <dd class="scale__detail t-num">{[plural(started['program-lead'], 'program lead', 'program leads'), plural(started['project-lead'], 'project lead', 'project leads'), plural(started.worker, 'worker', 'workers')].join(' · ')}</dd>
      </div>
      <div class="scale__item">
        <dt>Model requests</dt>
        <dd class="scale__value t-num">{count(sum('requests'))}</dd>
        <dd class="scale__detail t-num">{byModel.length ? byModel.map(([m, t]) => `${count(t.requests)} ${modelName(m)}`).join(' · ') : 'none yet'}</dd>
      </div>
      <div class="scale__item">
        <dt>Output tokens</dt>
        <dd class="scale__value t-num">{count(sum('outputTokens'))}</dd>
        <dd class="scale__detail">what the agents wrote</dd>
      </div>
      <div class="scale__item">
        <dt>Input tokens</dt>
        <dd class="scale__value t-num">{count(input)}</dd>
        <dd class="scale__detail t-num">{count(sum('cacheReadTokens'))} cache reads · {count(sum('cacheWriteTokens'))} cache writes · {count(sum('inputTokens'))} uncached</dd>
      </div>
    </dl>
  );
}

/** A project the program lead proposed, ready for the owner to approve whenever they choose. */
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
              <Badge tone="accent">Proposed</Badge>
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
          <Field label="Brief" hint="what you want the program to do">
            <TextArea rows={5} value={brief} onInput={(e) => setBrief((e.target as HTMLTextAreaElement).value)} />
          </Field>
          <Field label="Goal" hint="the condition it works toward until it holds">
            <TextArea rows={2} value={goal} onInput={(e) => setGoal((e.target as HTMLTextAreaElement).value)} />
          </Field>
          {err && <Callout tone="danger" title="The program lead didn't start">{err}</Callout>}
          <div class="start__bar">
            <Field label="Model">
              <Select value={model} onChange={(e) => setModel((e.target as HTMLSelectElement).value)}>
                <option value="opus">Opus</option><option value="fable">Fable</option><option value="sonnet">Sonnet</option><option value="haiku">Haiku</option>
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

/**
 * The newest section of the program lead's STATUS.md, if it keeps one: the text
 * from the first second-level heading to the next. A file without sections
 * reads whole, after its title.
 */
function newestStatus(file: string | null): string | null {
  if (!file) return null;
  const sections = file.split(/^## /m);
  if (sections.length > 1) return `## ${sections[1]!.trim()}`.replace(/^## (.*)\n/, '**$1**\n');
  return file.replace(/^# .*\n/, '').trim() || null;
}

interface RepoView {
  main: Array<{ sha: string; subject: string; author: string; date: string; parents: string[] }>;
}

const LANDED_SHOWN = 3;

/** One repository's main: its newest commits, each with who landed it. */
function LandedRepo({ v, name }: { v: View; name: string }) {
  const updates = v.events.filter((e) => e.type === 'repo.updated' && e.data.repo === name);
  const view = useFetch<RepoView>(`/api/repos/${encodeURIComponent(name)}`, updates.length);
  // A recorded run replayed in time reads the repositories as they ended, so
  // commits after the replay's position are left out.
  const clock = useContext(ClockContext);
  const main = (view?.main ?? []).filter((c) => clock.live || Date.parse(c.date) <= clock.now);
  const commits = main.slice(0, LANDED_SHOWN);
  return (
    <li class="landed__repo">
      <div class="landed__head">
        <a class="landed__name" href={`#/repo/${encodeURIComponent(name)}`}><code>{name}</code> main</a>
        {view && <span class="t-meta">{main.length} commits</span>}
      </div>
      {!view ? <p class="t-meta">Loading…</p> : (
        <ol class="landed__commits" role="list">
          {commits.map((c) => (
            <li class="landed__commit">
              <code class="landed__sha" title={c.sha}>{c.sha.slice(0, 7)}</code>
              <span class="landed__subject t-truncate" title={c.subject}><InlineText text={c.subject} /></span>
              <span class="landed__when t-meta">{c.author} · <Time ts={c.date} /></span>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/**
 * Where the program stands, from the people who know: the goal it
 * works toward, the lead's own status, its last report to the owner, and the
 * owner's last message to it, which in a program like the capstone carries the
 * owner's verification.
 */
function Standing({ v, lead }: { v: View; lead: Agent }) {
  const s = v.state;
  const programMain = v.events.filter((e) => e.type === 'repo.updated' && e.data.repo === 'program' && branchOf(e.data.ref) === 'main').length;
  const status = newestStatus(useFetch<string>(s.seq > 0 ? '/api/repos/program/file?path=STATUS.md' : null, programMain));
  const report = [...s.messages].reverse().find((m) => m.from === lead.name && m.to.includes('owner'));
  // What the owner wrote, not what a tool sent for them.
  const told = [...s.messages].reverse().find((m) => m.from === 'owner' && !m.via && m.to.includes(lead.name));
  return (
    <Card as="section" label="Where the program stands">
      {lead.goal && (
        <CardBody>
          <div class="standing__part">
            <h3 class="t-label">Goal</h3>
            <Expandable lines={3}><p class="t-prose"><InlineText text={lead.goal} /></p></Expandable>
          </div>
        </CardBody>
      )}
      {status && (
        <CardBody>
          <div class="standing__part">
            <h3 class="t-label standing__label">
              <span>Status</span>
              <span class="standing__source">kept by <AgentLink name={lead.name} /> in <a class="link" href="#/repo/program"><code>STATUS.md</code></a></span>
            </h3>
            <Expandable lines={7}><RichText text={status} /></Expandable>
          </div>
        </CardBody>
      )}
      {report && (
        <CardBody>
          <div class="standing__part">
            <h3 class="t-label standing__label">
              <span>Its last report to you</span>
              <span class="standing__source"><Time ts={report.ts} /> · <a class="link" href="#/chat">reply</a></span>
            </h3>
            <Expandable lines={5}><RichText text={report.text} /></Expandable>
          </div>
        </CardBody>
      )}
      {told && (
        <CardBody>
          <div class="standing__part">
            <h3 class="t-label standing__label">
              <span>Your last message</span>
              <span class="standing__source"><Time ts={told.ts} /></span>
            </h3>
            <Expandable lines={4}><RichText class="t-secondary" text={told.text} /></Expandable>
          </div>
        </CardBody>
      )}
      {!status && !report && !told && !lead.goal && <Empty>The program lead hasn't reported anything yet.</Empty>}
    </Card>
  );
}

/**
 * The agents, grouped as the program is: the lead and the workers it runs
 * itself, then each project with its lead and workers. Each says what it is
 * doing now, or last did, and how long ago.
 */
function People({ v, lead }: { v: View; lead: Agent }) {
  const s = v.state;
  const agents = Object.values(s.agents);
  const t = useTranscripts(agents);
  const projects = Object.values(s.projects).filter((p) => p.approvedAt);
  const own = agents.filter((a) => a.project === null && a.id !== lead.id).sort(liveFirst);
  const anyLive = agents.some((a) => LIVE.has(a.state));
  const row = (a: Agent, role?: string) => (
    <li class="person">
      <AgentRow agent={a} role={role} />
      <DoingLine v={v} agent={a} t={t.get(a.name)} />
    </li>
  );
  return (
    <section class="home__people" aria-labelledby="people">
      <div class="section-head">
        <h2 id="people">{anyLive ? 'Now' : 'Agents'}</h2>
        <span class="section-head__aside">{anyLive ? 'what each agent is doing' : 'what each did last'}</span>
      </div>
      <Card>
        <ul class="people" role="list">
          <li class="people__group">
            <ul class="people__rows" role="list">
              {row(lead, 'program lead')}
              {own.map((a) => row(a))}
            </ul>
          </li>
          {projects.map((p) => {
            const members = agents.filter((a) => a.project === p.name);
            const leads = members.filter((a) => a.role === 'project-lead').sort(liveFirst);
            const workers = members.filter((a) => a.role === 'worker').sort(liveFirst);
            return (
              <li class="people__group">
                <div class="people__head">
                  <h3 class="people__project">{p.name}</h3>
                  <span class="t-meta t-truncate" title={p.purpose}>{p.purpose.split('\n')[0]}</span>
                  <span class="people__spend t-meta t-num">{money(spentBy(members))} of {money(p.budget)}</span>
                </div>
                {members.length
                  ? <ul class="people__rows" role="list">{leads.map((a) => row(a, 'lead'))}{workers.map((a) => row(a))}</ul>
                  : <p class="people__none t-meta">No agents yet.</p>}
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

export function Home({ v }: { v: View }) {
  const s = v.state;
  const lead = programLead(s);
  const agents = Object.values(s.agents);
  const pending = Object.values(s.projects).filter((p) => !p.approvedAt);
  const repos = useFetch<string[]>(s.seq > 0 ? '/api/repos' : null);
  const ordered = [...(repos ?? [])].sort((a, b) => Number(a === 'program') - Number(b === 'program'));
  const summary = liveSummary(agents);
  const lastEnd = [...v.events].reverse().find((e) => e.type === 'agent.stopped' || e.type === 'agent.retired');
  const spent = spentBy(agents);

  return (
    <div class="page page--wide">
      <header class="page-head home-head">
        <h1>{s.settings?.name ?? 'Program'}</h1>
        {lead && (
          <p class="home-head__line">
            <StatusDot state={lead.state} />
            <span><AgentLink name={lead.name} /> is {lead.state}</span>
            <span class="t-meta">·</span>
            <span class="t-secondary">{summary ?? (lastEnd ? <>every session ended at <Time ts={lastEnd.ts} format="clock" /></> : 'every session has ended')}</span>
            <span class="t-meta">·</span>
            <span class="t-secondary t-num">{money(spent)} of {money(s.settings?.budget ?? 0)} spent</span>
          </p>
        )}
        {s.totals.started['program-lead'] > 0 && <Scale totals={s.totals} />}
      </header>

      {v.live && s.settings && !lead && <section class="section"><StartLead /></section>}

      {pending.length > 0 && (
        <section class="section home-stack" aria-label="Proposed projects">
          {pending.map((p) => <Approval p={p} live={v.live} by={nameOf(s, p.createdBy)} />)}
        </section>
      )}

      {lead ? (
        // Two columns for the owner's two questions: on the left, is it getting
        // where it should; on the right, what is happening now.
        <div class="section home">
          <div class="home__col">
            <section class="home__standing" aria-labelledby="standing">
              <div class="section-head"><h2 id="standing">Standing</h2><span class="section-head__aside">from the lead's status and messages</span></div>
              <Standing v={v} lead={lead} />
            </section>
            <section class="home__landed" aria-labelledby="landed">
              <div class="section-head"><h2 id="landed">Landed</h2><span class="section-head__aside">newest on each main</span></div>
              <Card>
                {repos && !repos.length ? <Empty>No repositories on this machine.</Empty> : (
                  <ul class="landed" role="list">{ordered.map((n) => <LandedRepo v={v} name={n} />)}</ul>
                )}
              </Card>
            </section>
          </div>
          <div class="home__col">
            <People v={v} lead={lead} />
            <section class="home__decisions" aria-labelledby="decisions">
              <div class="section-head"><h2 id="decisions">Decisions</h2><span class="section-head__aside">newest first</span></div>
              <Card><Activity s={s} events={v.events} limit={10} /></Card>
            </section>
          </div>
        </div>
      ) : !v.live && (
        <section class="section"><Card><Empty>No program lead in this run.</Empty></Card></section>
      )}
    </div>
  );
}
