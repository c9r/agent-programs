import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import { LIVE, type Agent, type Project, type RepoView } from '@ap/shared';
import { Badge, ClockContext, Empty, Expandable, InlineText, RichText, StatusDot, Time } from '../design/index.ts';
import { STATE_WORD, money, nameOf, type View } from '../lib/program.ts';
import type { TranscriptState } from '../lib/doing.ts';
import { hueOf, hueStyle } from '../lib/hue.ts';
import { activityOf, streamsOf } from '../lib/pulse.ts';
import { AgentLink, AgentRow, DoingLine, Names, Provide } from './bits.tsx';
import { Activity } from './activity.tsx';
import { Pulse, type Range } from './Pulse.tsx';

const spentBy = (agents: Agent[]) => agents.reduce((t, a) => t + a.spent, 0);
const liveFirst = (a: Agent, b: Agent) => Number(LIVE.has(b.state)) - Number(LIVE.has(a.state)) || a.createdAt.localeCompare(b.createdAt);

/** A count as people read it at a glance: 2.8M, 605M, 8.1K. */
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const count = (n: number) => compact.format(n);

/** A model as people say it: "Opus 4.5" for claude-opus-4-5. */
export const modelName = (m: string) => m.replace(/^claude-/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/^\w/, (c) => c.toUpperCase());

/**
 * The program at a glance, as figures: the lead's state, who is live, the
 * spend against the budget, what landed in the last day, and the scale of the
 * work.
 */
export function Facts({ v, lead }: { v: View; lead: Agent | undefined }) {
  return <Provide v={v}><FactsBody v={v} lead={lead} /></Provide>;
}

function FactsBody({ v, lead }: { v: View; lead: Agent | undefined }) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const agents = Object.values(s.agents);
  const live = agents.filter((a) => LIVE.has(a.state));
  const by = (st: Agent['state']) => live.filter((a) => a.state === st).length;
  const spent = spentBy(agents);
  const budget = s.settings?.budget ?? 0;
  const { totals } = s;
  const started = totals.started['program-lead'] + totals.started['project-lead'] + totals.started.worker;
  const models = Object.values(totals.models);
  const requests = models.reduce((t, m) => t + m.requests, 0);
  const output = models.reduce((t, m) => t + m.outputTokens, 0);
  const landings = activityOf(s, v.events).landings.filter((l) => l.deliverable);
  const today = landings.filter((l) => l.ts > clock.now - 86_400_000).length;
  const lastEnd = [...v.events].reverse().find((e) => e.type === 'agent.stopped' || e.type === 'agent.retired');
  const states = (['working', 'idle', 'starting'] as const).map((st) => [st, by(st)] as const).filter(([, n]) => n > 0);
  return (
    <dl class="facts">
      {lead && (
        <div class="fact">
          <dt>Program lead</dt>
          <dd class="fact__figure fact__figure--state"><StatusDot state={lead.state} />{STATE_WORD[lead.state]}</dd>
          <dd class="fact__sub"><AgentLink name={lead.name} /> on {modelName(lead.model)}</dd>
        </div>
      )}
      <div class="fact">
        <dt>Live agents</dt>
        <dd class="fact__figure t-num">{live.length}</dd>
        <dd class="fact__sub t-num">{live.length ? states.map(([w, n]) => `${n} ${w}`).join(' · ')
          : lastEnd ? <>every session ended <Time ts={lastEnd.ts} /></> : 'none yet'}</dd>
      </div>
      <div class="fact fact--spend">
        <dt>Spent</dt>
        <dd class="fact__figure t-num">{money(spent)}<span class="fact__of"> of {money(budget)}</span></dd>
        <dd class="fact__meter">
          <span class="fact__bar" role="meter" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={spent} aria-label="Spent of the budget" style={{ '--share': budget ? Math.min(100, (spent / budget) * 100) : 0 }} />
        </dd>
      </div>
      <div class="fact">
        <dt>Landed in 24 hours</dt>
        <dd class="fact__figure t-num">{today}</dd>
        <dd class="fact__sub t-num">{landings.length ? `${landings.length} on deliverables in all` : 'nothing on a deliverable yet'}</dd>
      </div>
      {started > 0 && (
        <div class="fact">
          <dt>Work</dt>
          <dd class="fact__figure t-num">{count(requests)}<span class="fact__of"> requests</span></dd>
          <dd class="fact__sub t-num">{started} {started === 1 ? 'agent' : 'agents'} started · {count(output)} tokens written</dd>
        </div>
      )}
    </dl>
  );
}

/**
 * A project the program lead proposed, ready for the owner to approve whenever
 * they choose. The approval itself is an island, set where `children` goes.
 */
export function ApprovalCard({ v, p, children }: { v: View; p: Project; children?: ComponentChildren }) {
  const s = v.state;
  return (
    <Provide v={v}>
      <article class="approval hued" style={hueStyle(hueOf(s, p.name))} aria-label={`Approve ${p.name}`}>
        <div class="approval__main">
          <div class="approval__head">
            <div class="approval__kicker">
              <Badge tone="accent">Project proposed</Badge>
              <span class="t-meta">by <AgentLink name={nameOf(s, p.createdBy)} /> · <Time ts={p.createdAt} /> · {money(p.budget)}</span>
            </div>
            <h3 class="approval__name">{p.name}</h3>
          </div>
          <RichText class="t-prose" text={p.purpose} />
        </div>
        {children}
      </article>
    </Provide>
  );
}

/**
 * The lead's STATUS.md, split into the part it keeps on top (the state, before
 * the first section) and its newest section. A file without sections reads
 * whole, after its title.
 */
function statusParts(file: string | null): { lede: string | null; section: string | null } {
  if (!file) return { lede: null, section: null };
  const body = file.replace(/^# .*\n/, '').trim();
  const [head = '', ...sections] = body.split(/^## /m);
  const lede = head.trim() || null;
  const section = sections.length ? `## ${sections[0]!.trim()}`.replace(/^## (.*)\n/, '**$1**\n') : null;
  return { lede, section };
}

const LANDED_SHOWN = 4;

/** One repository's main: its newest commits, each with who landed it. */
function LandedRepo({ v, name, view }: { v: View; name: string; view: RepoView | null }) {
  const s = v.state;
  const main = view?.main ?? [];
  const commits = main.slice(0, LANDED_SHOWN);
  return (
    <li class="landed__repo">
      <div class="landed__head">
        <a class="landed__name" href={`/repo/${encodeURIComponent(name)}`}><code>{name}</code></a>
        <span class="t-meta">{name === 'program' ? 'the program repository' : 'a deliverable'}</span>
      </div>
      {!view ? <p class="landed__loading t-meta">No history to read.</p> : (
        <ol class="landed__commits" role="list">
          {commits.map((c) => {
            const by = s.agents[Object.keys(s.agents).find((id) => s.agents[id]!.name === c.author) ?? ''];
            return (
              <li class="landed__commit hued" style={hueStyle(hueOf(s, by?.project))}>
                <code class="landed__sha" title={c.sha}>{c.sha.slice(0, 7)}</code>
                <span class="landed__subject t-truncate" title={c.subject}><InlineText text={c.subject} /></span>
                <span class="landed__when t-meta"><span class="landed__author">{c.author}</span> · <Time ts={c.date} /></span>
              </li>
            );
          })}
        </ol>
      )}
    </li>
  );
}

/**
 * Where the program stands, from the people who know: the lead's own status,
 * its last report to the owner, and the owner's last message to it, which in a
 * program like the capstone carries the owner's verification.
 */
function Standing({ v, lead, statusFile }: { v: View; lead: Agent; statusFile: string | null }) {
  const s = v.state;
  const status = statusParts(statusFile);
  const report = [...s.messages].reverse().find((m) => m.from === lead.name && m.to.includes('owner'));
  // What the owner wrote, not what a tool sent for them.
  const told = [...s.messages].reverse().find((m) => m.from === 'owner' && !m.via && m.to.includes(lead.name));
  const goalSet = [...v.events].reverse().find((e) => e.type === 'goal.set' && e.data.id === lead.id);
  const goalBy = goalSet ? nameOf(s, goalSet.actor) : null;
  const goalAt = goalSet?.ts;
  return (
    <section class="standing" aria-labelledby="standing">
      <div class="section-head"><h2 id="standing">Standing</h2><span class="section-head__aside">its goal, the lead's status, and its messages with you</span></div>
      {lead.goal && (
        <article class="standing__part">
          <h3 class="standing__label">
            <span>Goal</span>
            <span class="standing__source">{goalBy ? <>set by <AgentLink name={goalBy} /> · <Time ts={goalAt!} /></> : 'from its brief'}</span>
          </h3>
          <Expandable lines={4}><RichText class="t-prose" text={lead.goal} /></Expandable>
        </article>
      )}
      {(status.lede || status.section) && (
        <article class="standing__part">
          <h3 class="standing__label">
            <span>Status</span>
            <span class="standing__source">kept by <AgentLink name={lead.name} /> in <a class="link" href="/repo/program"><code>STATUS.md</code></a></span>
          </h3>
          <Expandable lines={9}>
            {status.lede && <RichText class="t-prose" text={status.lede} />}
            {status.section && <RichText class="t-prose standing__section" text={status.section} />}
          </Expandable>
        </article>
      )}
      {report && (
        <article class="standing__part">
          <h3 class="standing__label">
            <span>Its last report to you</span>
            <span class="standing__source"><Time ts={report.ts} /> · <a class="link" href="/lead">reply</a></span>
          </h3>
          <Expandable lines={6}><RichText class="t-prose" text={report.text} /></Expandable>
        </article>
      )}
      {told && (
        <article class="standing__part standing__part--owner">
          <h3 class="standing__label">
            <span>Your last message</span>
            <span class="standing__source"><Time ts={told.ts} /></span>
          </h3>
          <Expandable lines={4}><RichText class="t-talk t-secondary" text={told.text} /></Expandable>
        </article>
      )}
      {!lead.goal && !status.lede && !status.section && !report && !told && <Empty>The program lead hasn't reported anything yet.</Empty>}
    </section>
  );
}

/**
 * The agents, by stream as the program is organized: the lead and the workers
 * it runs itself, then each project in its hue. Live agents each get a line on
 * what they are doing; those that finished are named on one line, so a long
 * run reads as who is at work rather than everyone who ever was.
 */
function Now({ v, t }: { v: View; t: Map<string, TranscriptState> }) {
  const s = v.state;
  const agents = Object.values(s.agents);
  const anyLive = agents.some((a) => LIVE.has(a.state));
  const streams = streamsOf(s);
  const proposed = Object.values(s.projects);
  return (
    <section class="now" aria-labelledby="now">
      <div class="section-head">
        <h2 id="now">{anyLive ? 'Now' : 'Agents'}</h2>
        <span class="section-head__aside">{anyLive ? 'what each live agent is doing' : 'what each did last'}</span>
      </div>
      <ul class="streams" role="list">
        {streams.map((st) => {
          const p = proposed.find((x) => x.name === st.project);
          const members = [...st.agents].sort((a, b) => Number(b.role !== 'worker') - Number(a.role !== 'worker') || liveFirst(a, b));
          const live = members.filter((a) => LIVE.has(a.state));
          const ended = members.filter((a) => !LIVE.has(a.state));
          const shown = anyLive ? live : members;
          return (
            <li class="stream hued" style={hueStyle(hueOf(s, st.project))}>
              <div class="stream__head">
                <span class="swatch" />
                <h3 class="stream__name">{st.project ?? 'The lead and its own workers'}</h3>
                {p && <span class="stream__purpose t-meta t-truncate" title={p.purpose}>{p.purpose.split('\n')[0]}</span>}
                <span class="stream__spend t-meta t-num">{money(spentBy(st.agents))}{p ? ` of ${money(p.budget)}` : ''}</span>
              </div>
              {shown.length > 0 && (
                <ul class="stream__rows" role="list">
                  {shown.map((a) => (
                    <li class="person">
                      <AgentRow agent={a} role={a.role === 'program-lead' ? 'program lead' : a.role === 'project-lead' ? 'lead' : undefined} />
                      <DoingLine v={v} agent={a} t={t.get(a.name)} />
                    </li>
                  ))}
                </ul>
              )}
              {anyLive && ended.length > 0 && (
                <p class="stream__ended t-meta">
                  {live.length ? 'Also finished' : 'All finished'}: <Names names={ended.map((a) => a.name)} />
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Home under its figures and proposals: the pulse, then two columns for the
 * owner's two questions: on the left, is it getting where it should; on the
 * right, what is happening now.
 */
export function HomeBody({ v, lead, repos, statusFile, transcripts, range, rangeHref, decisions, decisionsHref }: {
  v: View;
  lead: Agent;
  repos: Array<{ name: string; view: RepoView | null }>;
  statusFile: string | null;
  transcripts: Map<string, TranscriptState>;
  range: string | null;
  rangeHref: (r: Range) => string;
  decisions: boolean;
  decisionsHref: string;
}) {
  // Deliverables first; the program repository's main is the lead's record.
  const ordered = [...repos].sort((a, b) => Number(a.name === 'program') - Number(b.name === 'program'));
  return (
    <Provide v={v}>
      <div class="section"><Pulse v={v} range={range} href={rangeHref} /></div>
      <div class="section home">
        <div class="home__col">
          <div class="home__standing"><Standing v={v} lead={lead} statusFile={statusFile} /></div>
          <section class="home__landed" aria-labelledby="landed">
            <div class="section-head"><h2 id="landed">Landed</h2><span class="section-head__aside">newest on each main</span></div>
            {!repos.length ? <Empty>No repositories on this machine.</Empty> : (
              <ul class="landed" role="list">{ordered.map((r) => <LandedRepo v={v} name={r.name} view={r.view} />)}</ul>
            )}
          </section>
        </div>
        <div class="home__col">
          <div class="home__now"><Now v={v} t={transcripts} /></div>
          <section class="home__decisions" aria-labelledby="decisions">
            <div class="section-head"><h2 id="decisions">Decisions</h2><span class="section-head__aside">what each level decided, newest first</span></div>
            <Activity s={v.state} events={v.events} limit={12} all={decisions} href={decisionsHref} />
          </section>
        </div>
      </div>
    </Provide>
  );
}
