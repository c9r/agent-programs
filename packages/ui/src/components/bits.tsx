import type { ComponentChildren } from 'preact';
import type { Agent } from '@ap/shared';
import { Badge, StatusDot, type BadgeTone } from '../design/index.ts';
import { family, money } from '../lib/program.ts';

/** An agent's model as a badge in its family's color. */
export function ModelBadge({ model }: { model: string }) {
  const f = family(model);
  const word = f === 'other' ? model : f[0]!.toUpperCase() + f.slice(1);
  return <Badge tone={f === 'other' ? 'neutral' : (f as BadgeTone)} title={model}>{word}</Badge>;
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
 * name with a word of role where the role isn't obvious, its model and its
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
