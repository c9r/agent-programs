import { useState } from 'preact/hooks';
import { agentByName, programLead, reportsOf, type Agent, type ProgramState } from '@ap/shared';
import { Card, Disclosure, Empty, Expandable, Icon, InlineText, LinkButton, Meter, RichText, StatusDot, Tabs, Time } from '../design/index.ts';
import { ROLE, given, money, nameOf, useFetch, type View } from '../lib/program.ts';
import { AgentLink, ModelBadge, Names } from './bits.tsx';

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

type Entry =
  | { kind: 'user'; ts: string; text: string; from: string }
  | { kind: 'assistant'; ts: string; text: string }
  | { kind: 'tool'; ts: string; name: string; input: string; result: string | null; isError: boolean };

const SOURCE: Record<string, string> = { plugin: 'Delivered by the program', goal: 'Goal', system: 'System' };

/**
 * Claude Code's own record of the session: its words, the turns it was given,
 * and its tool calls folded.
 */
function Transcript({ name, seq }: { name: string; seq: number }) {
  // Refetch as the program moves, at most every few events.
  const entries = useFetch<Entry[]>(`/api/transcript/${encodeURIComponent(name)}`, Math.floor(seq / 8));
  if (!entries) return <Empty>Loading the transcript…</Empty>;
  if (!entries.length) return <Empty>No transcript on this machine.</Empty>;
  return (
    <ol class="transcript" role="list">
      {entries.map((e) => {
        if (e.kind === 'tool') {
          const tool = e.name.replace(/^mcp__program__/, 'program.');
          return (
            <li class="transcript__tool" data-error={e.isError || undefined}>
              <details class="disclosure">
                <summary>
                  <Icon name="chevronRight" size="sm" />
                  <code class="transcript__name">{tool}</code>
                  <span class="transcript__args t-truncate">{e.input.slice(0, 200)}</span>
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
              <Expandable lines={8}><RichText class="t-small" text={text} /></Expandable>
            </li>
          );
        }
        return <li class="transcript__said"><RichText text={e.text} /></li>;
      })}
    </ol>
  );
}

function Panel({ v, a, initial }: { v: View; a: Agent; initial?: string }) {
  const s = v.state;
  const goals = v.events.filter((e) => e.type === 'goal.set' && e.data.id === a.id) as Array<Extract<typeof v.events[number], { type: 'goal.set' }>>;
  const current = goals[goals.length - 1];
  const earlier = goals.slice(0, -1).reverse();
  const msgs = s.messages.filter((m) => m.from === a.name || m.to.includes(a.name));
  const sup = a.supervisor === 'owner' ? 'owner' : nameOf(s, a.supervisor);
  const reports = reportsOf(s, a.id);
  const [tab, setTab] = useState<'messages' | 'transcript'>(initial === 'transcript' ? 'transcript' : 'messages');
  const firstLine = a.brief.split('\n').find((l) => l.trim()) ?? '';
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
          <p class="t-meta">
            Started <Time ts={a.createdAt} /> by {a.supervisor === 'owner' ? 'the owner' : <AgentLink name={sup} />}
            {a.backend === 'cloud' ? ' · in a cloud session' : ''}
          </p>
          <Meter label="Spend" value={<>{money(a.spent)} <span class="t-meta">of {money(given(v, a.id))}</span></>}
            spent={a.spent} given={given(v, a.id)} reserve={ENDED.has(a.state) ? 0 : a.delegated}
            legend={{ spent: `Spent ${money(a.spent)}`, reserve: `With its reports ${money(a.delegated)}` }} />
          {a.url && <div><LinkButton href={a.url} size="sm" external>{a.role === 'program-lead' ? 'Open in Remote Control' : 'Open its session'}</LinkButton></div>}
        </header>

        <div class="agent-panel__scroll">
          <section class="agent-panel__part" aria-labelledby="panel-goal">
            <h3 class="t-label" id="panel-goal">Goal</h3>
            {current
              ? <>
                  <div class="t-prose"><InlineText text={current.data.condition} /></div>
                  <p class="t-meta">Set by <AgentLink name={nameOf(s, current.actor)} /> · <Time ts={current.ts} format="clock" /></p>
                  {earlier.length > 0 && (
                    <Disclosure summary={earlier.length === 1 ? 'The goal it replaced' : `${earlier.length} goals it replaced`}>
                      <ol class="agent-panel__earlier" role="list">
                        {earlier.map((g) => (
                          <li>
                            <p class="t-secondary"><InlineText text={g.data.condition} /></p>
                            <p class="t-meta">Set by <AgentLink name={nameOf(s, g.actor)} /> · <Time ts={g.ts} format="clock" /></p>
                          </li>
                        ))}
                      </ol>
                    </Disclosure>
                  )}
                </>
              : <p class="t-meta">None.</p>}
          </section>

          <section class="agent-panel__part" aria-labelledby="panel-brief">
            <h3 class="t-label" id="panel-brief">Brief</h3>
            <Disclosure summary={<InlineText text={firstLine} />}>
              <RichText class="t-small" text={a.brief} />
            </Disclosure>
          </section>

          <div class="agent-panel__tabs">
            <Tabs label="Record" current={tab} onSelect={setTab} controls="panel-record"
              items={[{ key: 'messages', label: 'Messages', count: msgs.length }, { key: 'transcript', label: 'Transcript' }]} />
          </div>
          <div id="panel-record" role="tabpanel">
            {tab === 'messages' ? (
              msgs.length ? (
                <ol class="panel-messages" role="list">
                  {[...msgs].reverse().map((m) => (
                    <li class="panel-messages__item">
                      <p class="t-meta">
                        {m.from === a.name ? <>To <Names names={m.to} /></> : <>From <AgentLink name={m.from} /></>} · <Time ts={m.ts} format="clock-seconds" />
                      </p>
                      <Expandable lines={8}><RichText text={m.text} /></Expandable>
                    </li>
                  ))}
                </ol>
              ) : <Empty>No messages.</Empty>
            ) : a.backend === 'cloud' ? (
              <Empty>A cloud agent's transcript lives in its session at claude.ai.{a.url && <> <a class="link" href={a.url} target="_blank" rel="noreferrer">Open it</a>.</>}</Empty>
            ) : <Transcript name={a.name} seq={s.seq} />}
          </div>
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
        <p class="t-lede">Who started whom, as the platform recorded it. Select an agent for its goal, brief, messages and transcript.</p>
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
          {chosen && <div class="org__panel"><Panel v={v} a={chosen} initial={tab} key={chosen.id} /></div>}
        </div>
      ) : <Card><Empty>No agents yet. The program lead appears here once the owner starts it.</Empty></Card>}
    </div>
  );
}
