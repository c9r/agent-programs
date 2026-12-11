import type { ProgramEvent, ProgramState } from '@ap/shared';
import { branchOf } from '@ap/shared';
import { Fragment } from 'preact';
import { useContext, useState } from 'preact/hooks';
import { Button, ClockContext, Empty, InlineText, List, ListFoot, ListRow, Time, dayLabel } from '../design/index.ts';
import { money, nameOf, roleLabel } from '../lib/program.ts';
import { AgentLink } from './bits.tsx';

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
      return <>{who} started <AgentLink name={a.name} />, {roleLabel(a).toLowerCase()}{a.project ? ` for ${a.project}` : ''}, on {a.model} with {money(a.budget)}.</>;
    }
    case 'goal.set': return <>{who} set <AgentLink name={nameOf(s, e.data.id)} />'s goal: <span class="t-secondary"><InlineText text={e.data.condition} /></span></>;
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
      const tip = <><code>{e.data.after.slice(0, 7)}</code>{e.data.subject ? <> · <span class="t-secondary"><InlineText text={e.data.subject} /></span></> : null}</>;
      return curated ? <>{by} landed {tip} on <code>{e.data.repo}:{b}</code></> : <>{by} pushed <code>{e.data.repo}:{b}</code> at {tip}</>;
    }
    case 'agent.state':
      return e.data.state === 'failed' ? <><AgentLink name={nameOf(s, e.data.id)} /> failed: {e.data.reason}</> : null;
    default:
      return null;
  }
}

/**
 * The decisions, newest first: the last few, and all of them on request, so
 * oversight never has to leave the page.
 */
export function Activity({ s, events, limit }: { s: ProgramState; events: ProgramEvent[]; limit: number }) {
  const [all, setAll] = useState(false);
  const clock = useContext(ClockContext);
  const rows = events.map((e) => ({ e, text: describe(s, e) })).filter((r) => r.text !== null).reverse();
  if (!rows.length) return <Empty>Nothing has happened yet.</Empty>;
  const shown = all ? rows : rows.slice(0, limit);
  // Times read as the clock alone; a day heading goes over each day's rows
  // whenever any of them isn't on the reference day.
  const today = new Date(clock.now).toDateString();
  const dated = shown.some(({ e }) => new Date(e.ts).toDateString() !== today);
  return (
    <>
      <List dense label="Decisions">
        {shown.map(({ e, text }, i) => {
          const day = new Date(e.ts).toDateString();
          const head = dated && (i === 0 || new Date(shown[i - 1]!.e.ts).toDateString() !== day);
          return (
            <Fragment key={e.seq}>
              {head && <ListRow class="list__day"><span class="t-label">{dayLabel(e.ts, clock)}</span></ListRow>}
              <ListRow class="decision arrives">
                <span class="decision__time t-meta"><Time ts={e.ts} format="time" /></span>
                <span class="decision__text">{text}</span>
              </ListRow>
            </Fragment>
          );
        })}
      </List>
      {rows.length > limit && (
        <ListFoot>
          <Button variant="text" onClick={() => setAll(!all)}>{all ? 'Show the latest only' : `Show all ${rows.length}`}</Button>
        </ListFoot>
      )}
    </>
  );
}
