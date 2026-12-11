import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { LIVE, programLead, type Agent, type Settings as Limits } from '@ap/shared';
import { Button, Callout, ChoiceCards, Dialog, Icon, NavList, Select, TextInput, Time } from '../design/index.ts';
import { money, post, signOut, type View } from '../lib/program.ts';
import { setMode, useMode, useSystemScheme, type Mode } from '../lib/theme.ts';
import { AgentLink } from './bits.tsx';

type Section = 'appearance' | 'program' | 'session';
const SECTIONS: Array<{ key: Section; label: string }> = [
  { key: 'appearance', label: 'Appearance' },
  { key: 'program', label: 'Program' },
  { key: 'session', label: 'Sign-in and sessions' },
];

/** One labeled setting: its name and what it means, beside its control. */
function Setting({ name, hint, children, id }: { name: string; hint?: ComponentChildren; children: ComponentChildren; id?: string }) {
  return (
    <div class="setting">
      <div class="setting__label">
        {id ? <label class="setting__name" for={id}>{name}</label> : <span class="setting__name">{name}</span>}
        {hint && <span class="setting__hint">{hint}</span>}
      </div>
      <div class="setting__control">{children}</div>
    </div>
  );
}

/**
 * A miniature of this UI in one scheme: the sidebar with its current item, a
 * title, a card with lines of text, and the accent. It is drawn with the real
 * tokens under a fixed color-scheme, so it shows exactly what the choice gives.
 */
function Miniature({ scheme }: { scheme: 'light' | 'dark' }) {
  return (
    <span class={`mini mini--${scheme}`}>
      <span class="mini__side">
        <span class="mini__brand" />
        <span class="mini__nav mini__nav--on" />
        <span class="mini__nav" />
        <span class="mini__nav" />
      </span>
      <span class="mini__main">
        <span class="mini__title" />
        <span class="mini__card">
          <span class="mini__line" />
          <span class="mini__line mini__line--short" />
          <span class="mini__dot" />
        </span>
      </span>
    </span>
  );
}

function Appearance() {
  const mode = useMode();
  const system = useSystemScheme();
  return (
    <section class="settings__section" aria-labelledby="settings-appearance">
      <h2 id="settings-appearance">Appearance</h2>
      <div class="settings-group">
        <Setting name="Color mode" hint={<>For this browser only. System follows your device, which is set to {system} now.</>}>
          <ChoiceCards<Mode> label="Color mode" value={mode} onChange={setMode} items={[
            { key: 'system', label: 'System', icon: 'system', preview: <span class="mini-split"><Miniature scheme="light" /><Miniature scheme="dark" /></span> },
            { key: 'light', label: 'Light', icon: 'light', preview: <Miniature scheme="light" /> },
            { key: 'dark', label: 'Dark', icon: 'dark', preview: <Miniature scheme="dark" /> },
          ]} />
        </Setting>
      </div>
    </section>
  );
}

const MODELS = ['opus', 'sonnet', 'haiku', 'fable'];
type Draft = { budget: string; maxDepth: string; maxLocal: string; maxCloud: string; defaultModel: string };
const draftOf = (l: Limits): Draft => ({ budget: String(l.budget), maxDepth: String(l.maxDepth), maxLocal: String(l.maxLocal), maxCloud: String(l.maxCloud), defaultModel: l.defaultModel });

/**
 * The draft's problems, by field: what the daemon would accept but shouldn't be
 * sent.
 */
function problems(d: Draft, spent: number): Partial<Record<keyof Draft, string>> {
  const out: Partial<Record<keyof Draft, string>> = {};
  const whole = (s: string) => /^\d+$/.test(s.trim());
  const budget = Number(d.budget);
  if (!d.budget.trim() || !Number.isFinite(budget) || budget <= 0) out.budget = 'A budget is a positive number of dollars.';
  else if (budget < spent) out.budget = `The program has already spent ${money(spent)}.`;
  if (!whole(d.maxDepth)) out.maxDepth = 'A whole number, 0 or more.';
  if (!whole(d.maxLocal) || Number(d.maxLocal) < 1) out.maxLocal = 'A whole number, at least 1: the program lead needs one.';
  if (!whole(d.maxCloud)) out.maxCloud = 'A whole number, 0 or more.';
  return out;
}

/** Stopping every agent: the owner's last resort, behind a confirmation. */
function StopProgram({ live }: { live: Agent[] }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Setting name="Stop the program" hint="Stops every live session, workers first and the program lead last. Their work so far stays in the repositories and the log.">
      <Button variant="danger-quiet" icon="stop" disabled={!live.length} onClick={() => setOpen(true)}>
        {live.length ? `Stop ${live.length === 1 ? 'the 1 live agent' : `all ${live.length} live agents`}…` : 'Nothing is running'}
      </Button>
      {err && <Callout tone="danger" title="The program didn't stop">{err}</Callout>}
      <Dialog open={open} title="Stop every agent?" onClose={() => setOpen(false)} actions={<>
        <Button autoFocus onClick={() => setOpen(false)}>Keep running</Button>
        <Button variant="danger" disabled={busy} onClick={async () => {
          setBusy(true);
          const r = await post('/stop', {});
          setBusy(false);
          setOpen(false);
          setErr(r.ok ? null : r.error ?? 'The daemon refused it.');
        }}>{busy ? 'Stopping…' : 'Stop every agent'}</Button>
      </>}>
        <p class="t-secondary">The daemon ends all {live.length} live sessions now. Nothing in this UI starts them again.</p>
      </Dialog>
    </Setting>
  );
}

function Program({ v }: { v: View }) {
  const s = v.state;
  const limits = s.settings;
  const agents = Object.values(s.agents);
  const live = agents.filter((a) => LIVE.has(a.state));
  const spent = agents.reduce((t, a) => t + a.spent, 0);
  const editable = v.access === 'owner';
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = [...v.events].reverse().find((e) => e.type === 'settings.changed' || e.type === 'program.created');
  if (!limits) {
    return (
      <section class="settings__section" aria-labelledby="settings-program">
        <h2 id="settings-program">Program</h2>
        <p class="t-secondary">There is no program yet, so there are no limits to show.</p>
      </section>
    );
  }
  const d = draft ?? draftOf(limits);
  const bad = problems(d, spent);
  const dirty = JSON.stringify(d) !== JSON.stringify(draftOf(limits));
  const set = (k: keyof Draft) => (e: Event) => { setResult(null); setDraft({ ...d, [k]: (e.target as HTMLInputElement).value }); };
  const deepest = agents.reduce((m, a) => (LIVE.has(a.state) ? Math.max(m, a.depth) : m), -1);
  const liveLocal = live.filter((a) => a.backend !== 'cloud').length;
  const liveCloud = live.filter((a) => a.backend === 'cloud').length;
  const field = (k: keyof Draft, label: string, hint: ComponentChildren, prefix?: string) => (
    <Setting name={label} hint={hint} id={editable ? `limit-${k}` : undefined}>
      {editable
        ? <>
            <span class="setting__input">{prefix && <span class="t-secondary">{prefix}</span>}
              <TextInput narrow id={`limit-${k}`} inputMode={k === 'budget' ? 'decimal' : 'numeric'} value={d[k]} onInput={set(k)}
                aria-invalid={bad[k] ? true : undefined} aria-describedby={bad[k] ? `limit-${k}-err` : undefined} />
            </span>
            {bad[k] && <span class="t-small t-danger" id={`limit-${k}-err`}>{bad[k]}</span>}
          </>
        : <span class="setting__value">{prefix}{Number.isFinite(Number(d[k])) ? Number(d[k]).toLocaleString('en-US') : d[k]}</span>}
    </Setting>
  );
  return (
    <section class="settings__section" aria-labelledby="settings-program">
      <h2 id="settings-program">Program</h2>
      <p class="t-secondary settings__intro">
        The hard limits the daemon enforces on <span class="t-strong">{limits.name}</span>. Everything inside them is the agents' judgment.
        {changed && <> Last set <Time ts={changed.ts} format="clock" /> by the owner.</>}
      </p>
      {v.access === 'recorded' && <Callout icon="record" title="A recorded run">These are the limits it ran with. A recording can't be changed.</Callout>}
      <div class="settings-group">
        <Setting name="Name" hint="Set when the program was created.">
          <span class="setting__value">{limits.name}</span>
        </Setting>
        {field('budget', 'Budget', <>Notional dollars the whole program may spend, the program lead's budget. {money(spent)} spent so far.</>, '$')}
        {field('maxDepth', 'Deepest level', <>How deep an agent may sit: the program lead is 0, a project lead 1, its workers 2.{deepest >= 0 ? ` The deepest live agent is at ${deepest}.` : ''}</>)}
        {field('maxLocal', 'Live local sessions', <>Sessions on this machine at once, the program lead included. {liveLocal} live now.</>)}
        {field('maxCloud', 'Live cloud sessions', <>Claude Code cloud sessions at once. {liveCloud} live now.</>)}
        <Setting name="Default model" hint="What the program lead runs on when you name no model: Opus, since programs take on work that turns on judgment. Every other agent defaults to its supervisor's model." id={editable ? 'limit-defaultModel' : undefined}>
          {editable
            ? <Select id="limit-defaultModel" value={d.defaultModel} onChange={set('defaultModel')}>
                {[...new Set([...MODELS, d.defaultModel])].map((m) => <option value={m}>{m[0]!.toUpperCase() + m.slice(1)}</option>)}
              </Select>
            : <span class="setting__value">{d.defaultModel[0]!.toUpperCase() + d.defaultModel.slice(1)}</span>}
        </Setting>
      </div>
      {editable && (
        <div class="settings__bar">
          {result && <span class={result.ok ? 't-small t-secondary' : 't-small t-danger'} role="status">{result.text}</span>}
          <Button variant="ghost" disabled={!dirty || busy} onClick={() => { setDraft(null); setResult(null); }}>Revert</Button>
          <Button variant="primary" disabled={!dirty || busy || Object.keys(bad).length > 0} onClick={async () => {
            setBusy(true);
            const patch: Partial<Limits> = { budget: Number(d.budget), maxDepth: Number(d.maxDepth), maxLocal: Number(d.maxLocal), maxCloud: Number(d.maxCloud), defaultModel: d.defaultModel };
            const r = await post('/settings', patch, 'PATCH');
            setBusy(false);
            if (r.ok) { setDraft(null); setResult({ ok: true, text: 'Saved. The daemon holds every request to the new limits from now on.' }); }
            else setResult({ ok: false, text: r.error ?? 'The daemon refused it.' });
          }}>{busy ? 'Saving…' : 'Save changes'}</Button>
        </div>
      )}
      {editable && (
        <div class="settings-group settings-group--danger">
          <StopProgram live={live} />
        </div>
      )}
    </section>
  );
}

function Session({ v }: { v: View }) {
  const s = v.state;
  const lead = programLead(s);
  const cloud = Object.values(s.agents).filter((a) => a.backend === 'cloud' && a.url);
  const external = (href: string, text: string) => <a class="link settings__link" href={href} target="_blank" rel="noreferrer">{text}<Icon name="external" size="sm" /></a>;
  return (
    <section class="settings__section" aria-labelledby="settings-session">
      <h2 id="settings-session">Sign-in and sessions</h2>
      <div class="settings-group">
        {v.access === 'owner' && <>
          <Setting name="This browser" hint="You signed in with the one-time link the daemon printed when it started.">
            <span>Signed in as the program's owner.</span>
          </Setting>
          <Setting name="How long it lasts" hint="This browser keeps the owner token for this address only, and sends it with each request. The daemon keeps it only in memory.">
            <span>Until you sign out here or the daemon restarts. Each start makes a new token, so a restart signs every browser out.</span>
          </Setting>
          <Setting name="Another browser" hint="Each login link works once.">
            <span>Start the daemon again for a new link. That signs this browser out.</span>
          </Setting>
          <Setting name="Signing out" hint="Forgets the token in this browser. The daemon's other browsers stay signed in.">
            <Button onClick={signOut}>Sign out of this browser</Button>
          </Setting>
        </>}
        {v.access === 'recorded' && (
          <Setting name="This browser" hint="The replay server serves a recorded run read-only and asks no one to sign in.">
            <span>Reading a recorded run. Nothing here reaches an agent.</span>
          </Setting>
        )}
        {v.access === 'signed-out' && (
          <Setting name="This browser" hint="Each login link works once, and a daemon restart signs every browser out.">
            <span>Not signed in. Open the login link the daemon printed when it started, or start it again for a new one.</span>
          </Setting>
        )}
        {v.access !== 'signed-out' && (
          <Setting name="Remote Control" hint="The program lead runs as a Claude Code session with Remote Control on, so you can also talk to it at claude.ai, outside this UI.">
            {!lead ? <span class="t-secondary">No program lead yet.</span>
              : lead.url ? <span><AgentLink name={lead.name} />'s session: {external(lead.url, 'open it at claude.ai')}{!LIVE.has(lead.state) && <span class="t-meta"> · {lead.state}</span>}</span>
              : <span class="t-secondary">Its link appears when its session starts.</span>}
          </Setting>
        )}
        {cloud.length > 0 && (
          <Setting name="Cloud sessions" hint="Agents running in Claude Code cloud sessions, whose transcripts live at claude.ai.">
            <ul class="settings__sessions" role="list">
              {cloud.map((a) => <li><AgentLink name={a.name} /> {external(a.url!, 'open')}{!LIVE.has(a.state) && <span class="t-meta"> · {a.state}</span>}</li>)}
            </ul>
          </Setting>
        )}
      </div>
    </section>
  );
}

/**
 * The owner's Settings: how this browser shows the UI, the limits the daemon
 * holds the program to, and how the owner is signed in and where else the
 * program lead can be reached.
 */
export function Settings({ v, section }: { v: View; section?: string }) {
  const current: Section = section === 'program' || section === 'session' ? section : 'appearance';
  return (
    <div class="page page--wide">
      <header class="page-head">
        <h1>Settings</h1>
      </header>
      <div class="settings">
        <NavList label="Settings" on="sheet" items={SECTIONS.map((x) => ({ href: `#/settings/${x.key}`, label: x.label, current: x.key === current }))} />
        <div class="settings__body">
          {current === 'appearance' && <Appearance />}
          {current === 'program' && <Program v={v} />}
          {current === 'session' && <Session v={v} />}
        </div>
      </div>
    </div>
  );
}
