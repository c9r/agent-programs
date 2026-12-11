import { useContext, useEffect, useState } from 'preact/hooks';
import { LIVE, agentByName, programLead, reportsOf, type Agent, type ProgramState } from '@ap/shared';
import { Badge, Button, ClockContext, Empty, Expandable, Icon, InlineText, ListFoot, Meter, RichText, StatusDot, Tabs, Time } from '../design/index.ts';
import { ROLE, STATE_WORD, given, money, nameOf, type View } from '../lib/program.ts';
import { asOf, toolCall, useTranscripts, type TranscriptState } from '../lib/doing.ts';
import { hueOf, hueStyle } from '../lib/hue.ts';
import { activityOf, type Activity } from '../lib/pulse.ts';
import { AgentLink, DoingLine, ModelBadge, Names } from './bits.tsx';
import { AgentLane, laneWindow } from './Pulse.tsx';

const ENDED = new Set<Agent['state']>(['stopped', 'retired', 'failed']);

function roleWord(a: Agent): string | undefined {
  return a.role === 'program-lead' ? 'program lead' : a.role === 'project-lead' ? `leads ${a.project}` : undefined;
}

interface TreeCtx { s: ProgramState; selected?: string; dim: boolean; act: Activity; from: number; to: number }

function Node({ c, a }: { c: TreeCtx; a: Agent }) {
  const kids = reportsOf(c.s, a.id).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  return (
    <li class="org-tree__item hued" style={hueStyle(hueOf(c.s, a.project))}>
      <a href={`#/org/${encodeURIComponent(a.name)}`} class="org-node" aria-current={c.selected === a.name ? 'true' : undefined}
        data-dim={c.dim && ENDED.has(a.state) ? '' : undefined}>
        <StatusDot state={a.state} />
        <span class="org-node__name">
          <span class="agent" data-project={a.project ? '' : undefined}>{a.name}</span>
          {roleWord(a) && <span class="t-meta t-truncate">{roleWord(a)}</span>}
          <ModelBadge model={a.model} />
        </span>
        <AgentLane a={c.act} id={a.id} from={c.from} to={c.to} />
        <span class="agent-row__spend">{money(a.spent)}</span>
      </a>
      {kids.length > 0 && (
        <ul class="org-tree__group" role="list">
          {kids.map((k) => <Node c={c} a={k} />)}
        </ul>
      )}
    </li>
  );
}

const SOURCE: Record<string, string> = { plugin: 'Delivered by the program', goal: 'Goal', system: 'System' };
const SHOWN = 40;

/**
 * Claude Code's own record of the session, newest first, since the owner opens
 * it to see what the agent is doing: what it said, in the serif of the
 * program's own words; the turns it was given, set into the page; and its tool
 * calls folded to one mono line each, a call with no result yet marked
 * running.
 */
function Transcript({ a, t: read }: { a: Agent; t: TranscriptState | undefined }) {
  const [all, setAll] = useState(false);
  const t = asOf(read, useContext(ClockContext));
  if (a.backend === 'cloud') {
    return <Empty>A cloud agent's transcript lives in its session at claude.ai, not on this machine.{a.url && <> <a class="link" href={a.url} target="_blank" rel="noreferrer">Open it</a>.</>}</Empty>;
  }
  if (!t || t.status === 'loading') return <Empty>Reading the transcript…</Empty>;
  if (t.status === 'absent') return <Empty>No transcript for {a.name} on this machine.</Empty>;
  const entries = [...t.entries].reverse();
  const shown = all ? entries : entries.slice(0, SHOWN);
  const live = LIVE.has(a.state);
  return (
    <>
      <ol class="transcript" role="list" aria-label="Transcript, newest first">
        {shown.map((e, i) => {
          // The session's first turn is its brief; later ones were handed in.
          if (e.kind === 'tool') {
            const call = toolCall(e.name, e.input);
            const running = live && i === 0 && e.result === null;
            return (
              <li class="transcript__tool" data-error={e.isError || undefined}>
                <details class="disclosure">
                  <summary>
                    <Icon name="chevronRight" size="sm" />
                    <code class="transcript__name">{call.tool}</code>
                    <span class="transcript__args t-truncate">{call.what || e.input.slice(0, 200)}</span>
                    {running && <Badge tone="accent">running</Badge>}
                    <span class="transcript__time t-meta"><Time ts={e.ts} format="clock-seconds" /></span>
                  </summary>
                  <div class="disclosure__body transcript__io">
                    <pre>{e.input}</pre>
                    {e.result !== null && <pre class="transcript__result">{e.result}</pre>}
                  </div>
                </details>
              </li>
            );
          }
          if (e.kind === 'user') {
            const text = e.text.replace(/^The program-mod plugin sent a message:\s*/, '').replace(/\n\nThis is how Claude Code surfaces[\s\S]*$/, '');
            return (
              <li class="transcript__given">
                <div class="transcript__head t-meta"><span>{SOURCE[e.from] ?? (e === t.entries.find((x) => x.kind === 'user') ? 'Brief' : 'Given')}</span><Time ts={e.ts} format="clock-seconds" /></div>
                <Expandable lines={6}><RichText class="transcript__text" text={text} /></Expandable>
              </li>
            );
          }
          return (
            <li class="transcript__said">
              <div class="transcript__head t-meta"><span>{a.name} said</span><Time ts={e.ts} format="clock-seconds" /></div>
              <Expandable lines={10}><RichText class="t-prose t-prose--compact" text={e.text} /></Expandable>
            </li>
          );
        })}
      </ol>
      {entries.length > SHOWN && (
        <ListFoot><Button variant="text" onClick={() => setAll(!all)}>{all ? 'Show the newest only' : `Show all ${entries.length}`}</Button></ListFoot>
      )}
    </>
  );
}

type Tab = 'transcript' | 'messages' | 'goal';

function Panel({ v, a, tab: asked }: { v: View; a: Agent; tab?: string }) {
  const s = v.state;
  const goals = v.events.filter((e) => e.type === 'goal.set' && e.data.id === a.id) as Array<Extract<typeof v.events[number], { type: 'goal.set' }>>;
  const current = goals[goals.length - 1];
  const earlier = goals.slice(0, -1).reverse();
  const msgs = s.messages.filter((m) => m.from === a.name || m.to.includes(a.name));
  const sup = a.supervisor === 'owner' ? 'owner' : nameOf(s, a.supervisor);
  const reports = reportsOf(s, a.id);
  const t = useTranscripts([a]).get(a.name);
  // The tab is part of the address, so any tab can be linked to. With none
  // asked for, a local agent opens on its transcript and a cloud agent, whose
  // transcript isn't here, on its messages.
  const tab: Tab = asked === 'transcript' || asked === 'messages' || asked === 'goal' ? asked : a.backend === 'cloud' ? 'messages' : 'transcript';
  const href = (k: Tab) => `#/org/${encodeURIComponent(a.name)}/${k}`;
  return (
    <section class="agent-panel hued" style={hueStyle(hueOf(s, a.project))} aria-label={a.name}>
      <header class="agent-panel__head">
        <p class="agent-panel__kicker t-meta">
          <span class="agent-panel__swatch" />
          <span>{ROLE[a.role]}{a.project ? <> of <span class="agent-panel__project">{a.project}</span></> : ''}</span>
        </p>
        <div class="agent-panel__title">
          <h2>{a.name}</h2>
          <span class="agent-panel__state"><StatusDot state={a.state} />{STATE_WORD[a.state]}</span>
          <ModelBadge model={a.model} always />
        </div>
        <p class="t-small t-secondary">
          Reports to <AgentLink name={sup} />
          {reports.length > 0 && <> · leads <Names names={reports.map((r) => r.name)} /></>}
        </p>
        <div class="agent-panel__now">
          <h3 class="t-label">{LIVE.has(a.state) ? 'Now' : 'Last'}</h3>
          <DoingLine v={v} agent={a} t={t} standalone />
        </div>
        <Meter label="Spend" value={<>{money(a.spent)} <span class="t-meta">of {money(given(v, a.id))}</span></>}
          spent={a.spent} given={given(v, a.id)} reserve={ENDED.has(a.state) ? 0 : a.delegated}
          legend={{ spent: `Spent ${money(a.spent)}`, reserve: `With its reports ${money(a.delegated)}` }} />
        <p class="agent-panel__meta t-meta">
          <span>Started <Time ts={a.createdAt} /> by {a.supervisor === 'owner' ? 'the owner' : <AgentLink name={sup} />}{a.backend === 'cloud' ? ', in a cloud session' : ''}</span>
          {a.url && <a class="link" href={a.url} target="_blank" rel="noreferrer">{a.role === 'program-lead' ? 'Open in Remote Control' : 'Open its session'}<Icon name="external" size="sm" /></a>}
        </p>
      </header>

      <div class="agent-panel__scroll">
        <div class="agent-panel__tabs">
          <Tabs label="Record" current={tab} href={href}
            items={[{ key: 'transcript', label: 'Transcript' }, { key: 'messages', label: 'Messages', count: msgs.length }, { key: 'goal', label: 'Goal and brief' }]} />
        </div>
        {tab === 'transcript' && <Transcript a={a} t={t} />}
        {tab === 'messages' && (msgs.length ? (
          <ol class="panel-messages" role="list" aria-label="Messages, newest first">
            {[...msgs].reverse().slice(0, 200).map((m) => (
              <li class="panel-messages__item">
                <p class="transcript__head t-meta">
                  <span>{m.from === a.name ? <>To <Names names={m.to} /></> : <>From <AgentLink name={m.from} /></>}</span>
                  <Time ts={m.ts} format="clock-seconds" />
                </p>
                <Expandable lines={8}><RichText class="t-prose t-prose--compact" text={m.text} /></Expandable>
              </li>
            ))}
          </ol>
        ) : <Empty>No messages.</Empty>)}
        {tab === 'goal' && (
          <div class="agent-panel__goal">
            <section class="agent-panel__part" aria-labelledby="panel-goal">
              <h3 class="t-label" id="panel-goal">Goal</h3>
              {current
                ? <>
                    <p class="agent-panel__goal-text"><InlineText text={current.data.condition} /></p>
                    <p class="t-meta">Set by <AgentLink name={nameOf(s, current.actor)} /> · <Time ts={current.ts} format="clock" /></p>
                  </>
                : <p class="t-meta">None.</p>}
            </section>
            {earlier.length > 0 && (
              <section class="agent-panel__part" aria-labelledby="panel-earlier">
                <h3 class="t-label" id="panel-earlier">{earlier.length === 1 ? 'The goal it replaced' : 'Goals it replaced'}</h3>
                <ol class="agent-panel__earlier" role="list">
                  {earlier.map((g) => (
                    <li>
                      <p class="t-prose t-secondary"><InlineText text={g.data.condition} /></p>
                      <p class="t-meta">Set by <AgentLink name={nameOf(s, g.actor)} /> · <Time ts={g.ts} format="clock" /></p>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            <section class="agent-panel__part" aria-labelledby="panel-brief">
              <h3 class="t-label" id="panel-brief">Brief</h3>
              <RichText class="t-prose" text={a.brief} />
            </section>
          </div>
        )}
      </div>
    </section>
  );
}

export function Org({ v, selected, tab }: { v: View; selected?: string; tab?: string }) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const roots = Object.values(s.agents).filter((a) => a.supervisor === 'owner');
  // Dim ended agents only while others run; a finished program reads whole.
  const dim = Object.values(s.agents).some((a) => !ENDED.has(a.state));
  // With nothing chosen, the program lead is: the panel is never empty.
  const chosen = (selected ? agentByName(s, selected) : undefined) ?? programLead(s);
  const act = activityOf(s, v.events);
  const { from, to } = laneWindow(act, clock.now);
  const c: TreeCtx = { s, selected: chosen?.name, dim, act, from, to };
  // An agent chosen from elsewhere (a link in a message) is brought into view.
  useEffect(() => {
    const id = requestAnimationFrame(() => document.querySelector('.org-node[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(id);
  }, [chosen?.name, roots.length]);
  const live = Object.values(s.agents).filter((a) => LIVE.has(a.state)).length;
  return (
    <div class="page page--wide">
      <header class="page-head">
        <h1>Org chart</h1>
        <p class="t-lede">Who started whom, as the platform recorded it, with when each was working over the {to - from >= 86_400_000 ? 'last day' : 'run'}. Select an agent for what it is doing, its transcript, messages, goal and brief.</p>
      </header>
      {roots.length ? (
        <div class="org">
          <section class="org-tree" aria-label="Org chart">
            <div class="org-tree__head t-meta">
              <span class="org-tree__owner"><StatusDot state="owner" />owner</span>
              <span class="org-tree__axis"><span>{to - from >= 86_400_000 ? '−24h' : 'start'}</span><span>{clock.live ? 'now' : 'end'}</span></span>
              <span class="org-tree__spend">{live > 0 && `${live} live`}</span>
            </div>
            <ul class="org-tree__group org-tree__group--root" role="list">
              {roots.map((r) => <Node c={c} a={r} />)}
            </ul>
          </section>
          {chosen && <div class="org__panel"><Panel v={v} a={chosen} tab={tab} key={chosen.id} /></div>}
        </div>
      ) : <Empty>No agents yet. The program lead appears here once the owner starts it.</Empty>}
    </div>
  );
}
