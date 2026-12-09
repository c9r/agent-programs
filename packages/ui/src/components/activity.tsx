import type { ProgramEvent, ProgramState } from '@ap/shared';
import { branchOf } from '@ap/shared';
import { ROLE, money, nameOf } from '../lib/program.ts';
import { AgentLink, Rich } from './bits.tsx';

/**
 * An event as a sentence about a decision, or null for the platform's own
 * bookkeeping (states, deliveries, metering), which the owner doesn't read.
 */
export function describe(s: ProgramState, e: ProgramEvent) {
  const who = e.actor === 'owner' ? <>The owner</> : <AgentLink name={nameOf(s, e.actor)} />;
  switch (e.type) {
    case 'program.created': return <>The owner created the program with a budget of {money(e.data.settings.budget)}.</>;
    case 'settings.changed': return <>The owner changed the program's settings.</>;
    case 'agent.spawned': {
      const a = e.data.agent;
      return <>{who} started <AgentLink name={a.name} />, {ROLE[a.role].toLowerCase()}{a.project ? ` for ${a.project}` : ''}, on {a.model} with {money(a.budget)}.</>;
    }
    case 'goal.set': return <>{who} set <AgentLink name={nameOf(s, e.data.id)} />'s goal: <span class="ink2">{e.data.condition}</span></>;
    case 'project.created': return <>{who} proposed the project <b>{e.data.project.name}</b> with {money(e.data.project.budget)}.</>;
    case 'project.approved': return <>The owner approved <b>{e.data.name}</b>{e.data.budget ? ` with ${money(e.data.budget)}` : ''}.</>;
    case 'agent.stopped': return e.actor === 'daemon' ? <>The platform stopped <AgentLink name={nameOf(s, e.data.id)} />: {e.data.reason}.</> : <>{who} stopped <AgentLink name={nameOf(s, e.data.id)} />.</>;
    case 'agent.retired': return <>{who} retired <AgentLink name={nameOf(s, e.data.id)} />.</>;
    case 'agent.reassigned': return <><AgentLink name={nameOf(s, e.data.id)} /> now reports to <AgentLink name={nameOf(s, e.data.to)} />.</>;
    case 'budget.funded': return <>{who} gave <AgentLink name={nameOf(s, e.data.id)} /> {money(e.data.amount)} more.</>;
    case 'budget.exhausted': return <><AgentLink name={nameOf(s, e.data.id)} /> spent its budget.</>;
    case 'gate.refused': return <>The platform refused {who}'s request to {e.data.request} ({e.data.limit}): {e.data.detail}.</>;
    case 'repo.updated': {
      const b = branchOf(e.data.ref);
      // Proposals are pushed; project branches and main are curated, so a push
      // there lands work.
      const curated = b === 'main' || b.startsWith('project/');
      const by = e.data.pusher ? <AgentLink name={e.data.pusher} /> : 'Someone';
      const tip = <><code>{e.data.after.slice(0, 7)}</code>{e.data.subject ? <> · <span class="ink2"><Rich text={e.data.subject} /></span></> : null}</>;
      return curated ? <>{by} landed {tip} on <code>{e.data.repo}:{b}</code></> : <>{by} pushed <code>{e.data.repo}:{b}</code> at {tip}</>;
    }
    case 'agent.state':
      return e.data.state === 'failed' ? <><AgentLink name={nameOf(s, e.data.id)} /> failed: {e.data.reason}</> : null;
    default:
      return null;
  }
}

export function Activity({ s, events, limit }: { s: ProgramState; events: ProgramEvent[]; limit?: number }) {
  const rows = events.map((e) => ({ e, text: describe(s, e) })).filter((r) => r.text !== null);
  const shown = limit ? rows.slice(-limit) : rows;
  if (!shown.length) return <div class="empty">Nothing has happened yet.</div>;
  return (
    <div class="list">
      {[...shown].reverse().map(({ e, text }) => (
        <div class="item row" style={{ alignItems: 'baseline', gap: '14px' }} key={e.seq}>
          <span class="small muted num" style={{ width: '64px', flex: 'none' }}>{new Date(e.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
          <span class="grow" style={{ lineHeight: 1.45 }}>{text}</span>
        </div>
      ))}
    </div>
  );
}
