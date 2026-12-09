import { useContext, useState } from 'preact/hooks';
import { LIVE, agentByName, programLead, reportsOf, type Agent, type ProgramState } from '@ap/shared';
import { Badge, Button, ClockContext, Card, Empty, Expandable, Icon, InlineText, ListFoot, Meter, RichText, StatusDot, Tabs, Time } from '../design/index.ts';
import { ROLE, given, money, nameOf, type View } from '../lib/program.ts';
import { asOf, toolCall, useTranscripts, type TranscriptState } from '../lib/doing.ts';
import { AgentLink, DoingLine, ModelBadge, Names } from './bits.tsx';

const ENDED = new Set<Agent['state']>(['stopped', 'retired', 'failed']);

function roleWord(a: Agent): string | undefined {
  return a.role === 'program-lead' ? 'program lead' : a.role === 'project-lead' ? `leads ${a.project}` : undefined;
}

function Node({ s, a, selected, dim }: { s: ProgramState; a: Agent; selected?: string; dim: boolean }) {
  const kids = reportsOf(s, a.id).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  return (
    <li class="org-tree__item">
      <a href={`#/org/${encodeURIComponent(a.name)}`} class="org-node" aria-current={selected === a.name ? 'true' : undefined}
        data-dim={dim && ENDED.has(a.state) ? '' : undefined}>
        <StatusDot state={a.state} />
        <span class="org-node__name">
          <span class="agent">{a.name}</span>
          {roleWord(a) && <span class="t-meta t-truncate">{roleWord(a)}</span>}
        </span>
        <ModelBadge model={a.model} />
        <span class="agent-row__spend">{money(a.spent)}</span>
      </a>
      {kids.length > 0 && (
        <ul class="org-tree__group" role="list">
          {kids.map((k) => <Node s={s} a={k} selected={selected} dim={dim} />)}
        </ul>
      )}
    </li>
  );
}

const SOURCE: Record<string, string> = { plugin: 'Delivered by the program', goal: 'Goal', system: 'System' };
const SHOWN = 40;

/**
 * Claude Code's own record of the session, newest first, since the owner opens
 * it to see what the agent is doing: what it said, the turns it was given, and its
 * tool calls folded, a call with no result yet marked running.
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
                <div class="t-meta">{SOURCE[e.from] ?? 'Brief'} · <Time ts={e.ts} format="clock-seconds" /></div>
                <Expandable lines={6}><RichText class="t-small" text={text} /></Expandable>
              </li>
            );
          }
          return (
            <li class="transcript__said">
              <Expandable lines={10}><RichText text={e.text} /></Expandable>
              <div class="t-meta"><Time ts={e.ts} format="clock-seconds" /></div>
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
    <Card as="section" label={a.name}>
      <div class="agent-panel">
        <header class="agent-panel__head">
          <div class="agent-panel__title">
            <StatusDot state={a.state} />
            <h2>{a.name}</h2>
            <ModelBadge model={a.model} />
          </div>
          <p class="t-small t-secondary">
            {ROLE[a.role]}{a.project ? ` of ${a.project}` : ''} · {a.state} · reports to <AgentLink name={sup} />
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
              {[...msgs].reverse().map((m) => (
                <li class="panel-messages__item">
                  <p class="t-meta">
                    {m.from === a.name ? <>To <Names names={m.to} /></> : <>From <AgentLink name={m.from} /></>} · <Time ts={m.ts} format="clock-seconds" />
                  </p>
                  <Expandable lines={8}><RichText text={m.text} /></Expandable>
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
                      <div class="t-prose"><InlineText text={current.data.condition} /></div>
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
                        <p class="t-secondary"><InlineText text={g.data.condition} /></p>
                        <p class="t-meta">Set by <AgentLink name={nameOf(s, g.actor)} /> · <Time ts={g.ts} format="clock" /></p>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              <section class="agent-panel__part" aria-labelledby="panel-brief">
                <h3 class="t-label" id="panel-brief">Brief</h3>
                <RichText class="t-small" text={a.brief} />
              </section>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

export function Org({ v, selected, tab }: { v: View; selected?: string; tab?: string }) {
  const s = v.state;
  const roots = Object.values(s.agents).filter((a) => a.supervisor === 'owner');
  // Dim ended agents only while others run; a finished program reads whole.
  const dim = Object.values(s.agents).some((a) => !ENDED.has(a.state));
  // With nothing chosen, the program lead is: the panel is never empty.
  const chosen = (selected ? agentByName(s, selected) : undefined) ?? programLead(s);
  return (
    <div class="page page--wide">
      <header class="page-head">
        <h1>Org chart</h1>
        <p class="t-lede">Who started whom, as the platform recorded it. Select an agent for what it is doing, its transcript, messages, goal and brief.</p>
      </header>
      {roots.length ? (
        <div class="org">
          <Card as="section" label="Org chart">
            <div class="org-tree">
              <div class="org-tree__owner"><StatusDot state="owner" /><span class="t-meta">owner</span></div>
              <ul class="org-tree__group" role="list">
                {roots.map((r) => <Node s={s} a={r} selected={chosen?.name} dim={dim} />)}
              </ul>
            </div>
          </Card>
          {chosen && <div class="org__panel"><Panel v={v} a={chosen} tab={tab} key={chosen.id} /></div>}
        </div>
      ) : <Card><Empty>No agents yet. The program lead appears here once the owner starts it.</Empty></Card>}
    </div>
  );
}
