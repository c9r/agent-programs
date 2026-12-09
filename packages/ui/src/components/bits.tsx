import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import { LIVE, type Agent } from '@ap/shared';
import { Badge, ClockContext, InlineText, StatusDot, Time, type BadgeTone } from '../design/index.ts';
import { family, money, type View } from '../lib/program.ts';
import { QUIET_MS, asOf, doingOf, type TranscriptState } from '../lib/doing.ts';

/** An agent's model as a badge in its family's color. */
export function ModelBadge({ model }: { model: string }) {
  const f = family(model);
  const label = f === 'other' ? model : f[0]!.toUpperCase() + f.slice(1);
  return <Badge tone={f === 'other' ? 'neutral' : (f as BadgeTone)} title={model}>{label}</Badge>;
}

/**
 * An agent's name, linking to its place in the org chart. The owner and the
 * platform aren't agents, so they don't link.
 */
export function AgentLink({ name }: { name: string }) {
  if (name === 'owner' || name === 'platform' || name === 'daemon') return <span class="agent">{name === 'daemon' ? 'platform' : name}</span>;
  return <a class="agent" href={`#/org/${encodeURIComponent(name)}`}>{name}</a>;
}

/** A list of names: "a, b and c". */
export function Names({ names }: { names: string[] }) {
  return <>{names.map((n, i) => <>{i === 0 ? '' : i === names.length - 1 ? ' and ' : ', '}<AgentLink name={n} /></>)}</>;
}

/**
 * An agent as one line, the same wherever agents are listed: its state, its
 * name with a label of role where the role isn't obvious, its model and its
 * spend. The spend column is fixed, so rows line up down a list.
 */
export function AgentRow({ agent, role, children }: { agent: Agent; role?: string; children?: ComponentChildren }) {
  return (
    <div class="agent-row">
      <StatusDot state={agent.state} />
      <span class="agent-row__name">
        <AgentLink name={agent.name} />
        {role && <span class="t-meta t-truncate">{role}</span>}
        {children}
      </span>
      <ModelBadge model={agent.model} />
      <span class="agent-row__spend">{money(agent.spent)}</span>
    </div>
  );
}

/**
 * What an agent is doing now, or last did, and how long ago, under its row. A
 * tool call still running says "running"; a live agent whose newest activity is
 * old says it has been quiet. Where the line came from is its tooltip, and an
 * agent whose transcript should be here but isn't says so.
 */
export function DoingLine({ v, agent, t, standalone }: { v: View; agent: Agent; t: TranscriptState | undefined; standalone?: boolean }) {
  const cls = standalone ? 'doing doing--standalone' : 'doing';
  const clock = useContext(ClockContext);
  const live = LIVE.has(agent.state);
  const d = doingOf(v, agent, asOf(t, clock));
  const local = agent.backend !== 'cloud' && agent.backend !== 'scripted';
  if (!d) {
    return <p class={`${cls} t-meta`}>{t?.status === 'loading' ? 'Reading its transcript…' : 'Nothing yet.'}</p>;
  }
  const verb = d.running && !live ? 'ran' : d.verb;
  const quiet = live && agent.state === 'working' && clock.live && clock.now - Date.parse(d.ts) > QUIET_MS;
  const source = d.source === 'transcript' ? 'From its transcript' : local && t?.status === 'absent'
    ? 'From the event log: its transcript isn\u2019t on this machine' : 'From the event log';
  return (
    <p class={cls} title={source} data-running={d.running && live ? '' : undefined}>
      <span class="doing__verb">{verb[0]!.toUpperCase() + verb.slice(1)}</span>
      {d.tool && <code class="doing__tool">{d.tool}</code>}
      <span class="doing__text"><InlineText text={d.text} /></span>
      <span class="doing__when" data-quiet={quiet ? '' : undefined}>
        {quiet ? <>quiet since <Time ts={d.ts} /></> : <Time ts={d.ts} />}
      </span>
    </p>
  );
}
