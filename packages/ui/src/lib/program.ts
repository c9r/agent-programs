import { LIVE, emptyState, type Agent, type OwnerAccess, type ProgramEvent, type ProgramState } from '@ap/shared';

/**
 * The program as a page renders it, on the server: the daemon's own state and
 * log, who is reading, and the moment the page was rendered.
 */
export interface View {
  state: ProgramState;
  events: ProgramEvent[];
  access: OwnerAccess;
  now: number;
}

/** The view for a request, from what the daemon handed the UI's server. */
export function viewOf(locals: App.Locals): View {
  const owner = locals.access === 'owner';
  // A browser the daemon refuses is shown nothing of the program.
  return owner
    ? { state: locals.program.state, events: locals.program.events(), access: locals.access, now: Date.now() }
    : { state: emptyState(), events: [], access: locals.access, now: Date.now() };
}

/**
 * What is ready for the owner, everywhere in the chrome: projects proposed,
 * and what the program has said to the owner since the owner last spoke.
 * States the owner acts on when they choose, never a queue they owe.
 */
export function readyForOwner(s: ProgramState) {
  const proposed = Object.values(s.projects).filter((p) => !p.approvedAt);
  const lastSaid = [...s.messages].reverse().find((m) => m.from === 'owner');
  const fresh = s.messages.filter((m) => m.to.includes('owner') && (!lastSaid || m.ts > lastSaid.ts));
  return { proposed, fresh };
}

/**
 * A change sent to the owner API, from an island. The page's service worker
 * adds the owner token, as it does to every request from this origin.
 */
export async function post(path: string, body: unknown, method: 'POST' | 'PATCH' = 'POST'): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (r.ok) return { ok: true };
  return { ok: false, error: ((await r.json().catch(() => ({}))) as any).error ?? r.statusText };
}

// ---- Text and numbers, as the owner reads them ----

/**
 * Dollars. Budgets are whole dollars and read as "$30"; spend reads to the
 * cent, "$14.30", so a column of it lines up.
 */
export function money(n: number): string {
  if (n === 0) return '$0';
  if (n < 0.01) return '<$0.01';
  return `$${n.toLocaleString('en-US', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * The live agents by state, the zeros left out: "3 live: 1 working, 2 idle".
 */
export function liveSummary(agents: Agent[]): string | null {
  const live = agents.filter((a) => LIVE.has(a.state));
  if (!live.length) return null;
  const order: Array<Agent['state']> = ['working', 'idle', 'starting'];
  const parts = order.map((st) => [st, live.filter((a) => a.state === st).length] as const).filter(([, n]) => n > 0);
  if (parts.length === 1) return live.length === 1 ? `1 live, ${parts[0]![0]}` : `${live.length} live, all ${parts[0]![0]}`;
  return `${live.length} live: ${parts.map(([st, n]) => `${n} ${st}`).join(', ')}`;
}

/** A model's family, for its badge: opus, sonnet, haiku, fable. */
export function family(model: string): string {
  return /fable|mythos/.test(model) ? 'fable' : /haiku/.test(model) ? 'haiku' : /sonnet/.test(model) ? 'sonnet' : /opus/.test(model) ? 'opus' : 'other';
}

export const ROLE: Record<Agent['role'], string> = { 'program-lead': 'Program lead', 'project-lead': 'Project lead', worker: 'Worker' };

/** The role an agent works in, as a label: a program's own role by its name, `design-lead` as "Design lead". */
export function roleLabel(a: Agent): string {
  if (!a.roleName || a.roleName === a.role) return ROLE[a.role];
  const words = a.roleName.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const STATE_WORD: Record<Agent['state'], string> = {
  starting: 'Starting', working: 'Working', idle: 'Idle', stopped: 'Stopped', retired: 'Retired', failed: 'Failed',
};

/**
 * What an agent was given: its starting budget plus what its supervisor funded
 * since.
 */
export function given(v: View, id: string): number {
  let total = 0;
  for (const e of v.events) {
    if (e.type === 'agent.spawned' && e.data.agent.id === id) total += e.data.agent.budget;
    if (e.type === 'budget.funded' && e.data.id === id) total += e.data.amount;
  }
  return total;
}

export function nameOf(s: ProgramState, id: string): string {
  return id === 'owner' || id === 'daemon' ? id : s.agents[id]?.name ?? id;
}
