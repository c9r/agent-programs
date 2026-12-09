import type { Agent } from '@ap/shared';
import { family, money, STATE_WORD } from '../lib/program.ts';


export function StateDot({ state }: { state: Agent['state'] }) {
  return <span class={`dot ${state}`} title={STATE_WORD[state]} />;
}

export function ModelPill({ model }: { model: string }) {
  const f = family(model);
  return <span class={`pill ${f}`}>{f === 'other' ? model : f[0]!.toUpperCase() + f.slice(1)}</span>;
}

/**
 * What an agent spent itself against what it was given. While it runs, what it
 * has handed to its reports shows as held; once it stops, that has been spent
 * or returned.
 */
export function Budget({ spent, given, held = 0 }: { spent: number; given: number; held?: number }) {
  const total = given || 1;
  return (
    <div class="row" style={{ gap: '10px' }}>
      <div class="bar grow">
        <i class="spent" style={{ width: `${Math.min(100, (spent / total) * 100)}%` }} />
        <i class="held" style={{ width: `${Math.min(100, (held / total) * 100)}%` }} />
      </div>
      <span class="small ink2 num">{money(spent)} spent of {money(given)}{held > 0 ? ` · ${money(held)} with reports` : ''}</span>
    </div>
  );
}

export function AgentLink({ name }: { name: string }) {
  if (name === 'owner' || name === 'platform') return <span style={{ fontWeight: 550 }}>{name}</span>;
  return <a href={`#/org/${encodeURIComponent(name)}`} style={{ textDecoration: 'none', fontWeight: 550 }}>{name}</a>;
}

/** Renders text with SHAs and branch names set in mono. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(\b[0-9a-f]{7,40}\b|`[^`]+`)/g);
  return (
    <span class="text">
      {parts.map((p, i) => (i % 2 === 1 ? <code key={i}>{p.replace(/`/g, '')}</code> : p))}
    </span>
  );
}
