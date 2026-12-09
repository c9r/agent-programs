import { useEffect, useState } from 'preact/hooks';
import { apply, emptyState, type Agent, type ProgramEvent, type ProgramState } from '@ap/shared';

/**
 * The program as the UI sees it: the same fold of the event log the daemon
 * keeps, built here from the owner API's event stream, plus the log itself.
 */
export interface View {
  state: ProgramState;
  events: ProgramEvent[];
  live: boolean;
  connected: boolean;
}

let view: View = { state: emptyState(), events: [], live: false, connected: false };
const listeners = new Set<() => void>();
let started = false;
let pending = false;

function notify(): void {
  // Events arrive in bursts; render once per frame.
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    view = { ...view };
    for (const l of listeners) l();
  });
}

function start(): void {
  if (started) return;
  started = true;
  fetch('/api/state').then((r) => r.json()).then((s) => { view.live = Boolean(s.live); notify(); }).catch(() => {});
  // ?static loads the log once, for screenshots and for reading a recorded run
  // without a stream.
  if (new URLSearchParams(location.search).has('static')) {
    fetch('/api/events').then((r) => r.json()).then((events: ProgramEvent[]) => {
      for (const e of events) { apply(view.state, e); view.events.push(e); }
      view.connected = true;
      notify();
    }).catch(() => {});
    return;
  }
  const source = new EventSource('/api/events/stream');
  source.onopen = () => { view.connected = true; notify(); };
  source.onerror = () => { view.connected = false; notify(); };
  source.onmessage = (m) => {
    const e = JSON.parse(m.data) as ProgramEvent;
    if (e.seq <= view.state.seq) return;
    apply(view.state, e);
    view.events.push(e);
    notify();
  };
}

export function useProgram(): View {
  const [, tick] = useState(0);
  useEffect(() => {
    start();
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return view;
}

/** Fetches JSON once per key, refetching when `again` changes. */
export function useFetch<T>(url: string | null, again: unknown = null): T | null {
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    if (!url) { setData(null); return; }
    let live = true;
    fetch(url).then((r) => (r.ok ? (r.headers.get('content-type')?.includes('json') ? r.json() : r.text()) : null)).then((d) => { if (live) setData(d as T); }).catch(() => {});
    return () => { live = false; };
  }, [url, again]);
  return data;
}

export async function post(path: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (r.ok) return { ok: true };
  return { ok: false, error: ((await r.json().catch(() => ({}))) as any).error ?? r.statusText };
}

// ---- Words and numbers, as the owner reads them ----

export function money(n: number): string {
  if (n === 0) return '$0';
  if (n < 0.01) return '<$0.01';
  if (Number.isInteger(n)) return `$${n}`;
  return `$${n < 10 ? n.toFixed(2) : n.toFixed(1)}`;
}

export function ago(ts: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(ts)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function clock(ts: string): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
}

/** A model's family, for its pill: opus, haiku, fable. */
export function family(model: string): string {
  return /fable|mythos/.test(model) ? 'fable' : /haiku/.test(model) ? 'haiku' : /opus/.test(model) ? 'opus' : 'other';
}

export const ROLE: Record<Agent['role'], string> = { 'program-lead': 'Program lead', 'project-lead': 'Project lead', worker: 'Worker' };

export const STATE_WORD: Record<Agent['state'], string> = {
  starting: 'Starting', working: 'Working', waiting: 'Waiting', idle: 'Idle', stopped: 'Stopped', retired: 'Retired', failed: 'Failed',
};

/** Which way a message went in the org chart: up to a supervisor, down to a report, or across. */
export function direction(s: ProgramState, from: string, to: string): 'up' | 'down' | 'across' {
  if (to === 'owner') return 'up';
  if (from === 'owner' || from === 'platform') return 'down';
  const a = Object.values(s.agents).find((x) => x.name === from);
  const b = Object.values(s.agents).find((x) => x.name === to);
  if (!a || !b) return 'across';
  if (a.supervisor === b.id) return 'up';
  if (b.supervisor === a.id) return 'down';
  return 'across';
}

/** What an agent was given: its starting budget plus what its supervisor funded since. */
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
