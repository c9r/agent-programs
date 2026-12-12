// Agents' lifecycles, scripted against a fake backend: pausing at budget and
// waking when funded, resuming and reviving without a second session, and
// nobody left waiting on an agent that failed. Each case is one a review found
// broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { replacedSession } from '../../packages/mcp/src/index.ts';
import { Daemon, QUIET_MS } from '../../packages/daemon/src/daemon.ts';
import { Store } from '../../packages/daemon/src/store.ts';
import type { SessionBackend, SessionSpec } from '../../packages/daemon/src/backend.ts';
import { agentByName, type Agent, type Settings } from '../../packages/shared/src/index.ts';

const SETTINGS: Settings = { name: 'p', budget: 20, maxDepth: 3, maxLocal: 10, maxCloud: 0, defaultModel: 'opus' } as Settings;
/** About $0.08 on Opus. */
const REQUEST = { model: 'claude-opus-5-5', input_tokens: 10_000, output_tokens: 1_000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

/** A backend that starts sessions instantly, records what it was asked, and can hold a revive open. */
class Fake implements SessionBackend {
  readonly log: string[] = [];
  n = 0;
  hold: Promise<void> | null = null;
  /** Names whose resumes fail. */
  failResume = new Set<string>();
  daemon!: Daemon;
  async start(spec: SessionSpec): Promise<void> {
    if (spec.resume && this.failResume.has(spec.agent.name)) throw new Error('no such session');
    this.n++;
    this.log.push(`start ${spec.agent.name}`);
    this.daemon.reporter.session(spec.agent.id, `s${this.n}`, null);
  }
  async stop(a: Agent): Promise<void> {
    this.log.push(`stop ${a.name} ${a.sessionId}`);
  }
  async revive(spec: SessionSpec): Promise<void> {
    await this.hold;
    this.n++;
    this.log.push(`revive ${spec.agent.name}`);
    this.daemon.reporter.session(spec.agent.id, `s${this.n}`, null);
  }
}

function open(root: string, fake = new Fake()): { d: Daemon; store: Store; fake: Fake } {
  const store = new Store(join(root, 'daemon.db'));
  const d = new Daemon(store, { local: fake, lead: fake });
  fake.daemon = d;
  return { d, store, fake };
}

async function program(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'ap-lifecycle-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const o = open(root);
  o.d.createProgram(SETTINGS);
  const lead = await o.d.startLead({ name: 'lead', brief: 'b', goal: 'g' });
  return { ...o, root, lead: lead.id };
}

const to = (d: Daemon, name: string) => d.state.messages.filter((m) => m.to.includes(name)).map((m) => m.text);

test('a paused agent: its supervisor hears at once, in the log, and funding wakes it', async (t) => {
  const { d, store, root, lead } = await program(t);
  await d.spawn(lead, { name: 'w1', brief: 'b', goal: 'g', budget: 0.05 });
  const w1 = agentByName(d.state, 'w1')!.id;
  d.inbox(w1);
  d.meter(w1, { state: 'working' });
  d.meter(w1, { usage: REQUEST });
  assert.ok(to(d, 'lead').some((m) => /w1 has spent its budget/.test(m)), 'the lead hears mid-turn, not when the turn ends');
  assert.equal(d.inbox(w1).exhausted, true);
  store.close();

  // A restart between the crossing and the end of the turn loses nothing.
  const again = open(root);
  assert.equal(to(again.d, 'lead').filter((m) => /w1 has spent its budget/.test(m)).length, 1);
  again.d.fund(lead, 'w1', 1);
  const woke = again.d.inbox(w1);
  assert.equal(woke.exhausted, false);
  assert.ok(woke.items.some((i) => i.kind === 'message' && /lead funded you/.test(i.text)), 'funding starts its next turn');
  again.store.close();
});

test('an agent may hand away all of its headroom, but no more', async (t) => {
  const { d, lead } = await program(t);
  d.meter(lead, { usage: REQUEST });
  const room = 20 - d.state.agents[lead]!.spent;
  await assert.rejects(d.spawn(lead, { name: 'w1', brief: 'b', goal: 'g', budget: room + 1 }), /more than your headroom/);
  await d.spawn(lead, { name: 'w1', brief: 'b', goal: 'g', budget: room });
  const w1 = Object.values(d.state.agents).find((a) => a.name === 'w1')!;
  assert.equal(w1.budget, room);
});

test('the owner raising the program budget wakes a paused lead', async (t) => {
  const { d, lead } = await program(t);
  d.changeSettings({ budget: 0.05 });
  d.meter(lead, { usage: REQUEST });
  assert.ok(to(d, 'owner').some((m) => /lead has spent its budget/.test(m)));
  d.changeSettings({ budget: 20 });
  assert.ok(to(d, 'lead').some((m) => /The owner funded you/.test(m)));
});

test('a resumed session is not taken for a lost one', async (t) => {
  const { d, fake, lead } = await program(t);
  await d.spawn(lead, { name: 'w1', brief: 'b', goal: 'g', budget: 1 });
  await d.stop(lead, 'w1');
  await d.resume(lead, 'w1', 0.5);
  // Every session started long ago by the liveness clock.
  await d.reviveQuiet(QUIET_MS, performance.now() - 10 * QUIET_MS);
  assert.ok(!fake.log.some((l) => l.startsWith('revive w1')), fake.log.join('\n'));
});

test('a stop that arrives while a session is revived ends the new session too', async (t) => {
  const { d, fake, lead } = await program(t);
  d.setState(lead, 'idle');
  let release!: () => void;
  fake.hold = new Promise((r) => (release = r));
  const reviving = d.reviveQuiet(0, performance.now() - 1);
  await new Promise((r) => setImmediate(r));
  await d.stopAll('the owner stopped the program');
  release();
  await reviving;
  const last = d.state.agents[lead]!.sessionId;
  assert.notEqual(last, 's1', 'the lead was revived');
  assert.equal(d.state.agents[lead]!.state, 'stopped');
  assert.ok(fake.log.includes(`stop lead ${last}`), `the revived session ${last} was stopped:\n${fake.log.join('\n')}`);
});

test('a replaced session holds no credential to take its agent\'s messages', async (t) => {
  const { d, store, lead } = await program(t);
  const old = store.tokenFor(lead)!;
  d.setState(lead, 'idle');
  await d.reviveQuiet(0, performance.now() - 1);
  assert.ok(d.state.agents[lead]!.sessionId !== 's1', 'the lead was revived');
  assert.equal(store.agentForToken(old)?.current, false);
  assert.equal(store.agentForToken(store.tokenFor(lead)!)?.current, true);
  d.say('hello');
  const replaced = replacedSession(d);
  assert.deepEqual(replaced.inbox(lead), { items: [], exhausted: true, goal: null });
  assert.throws(() => replaced.send(lead, ['owner'], 'x'), /replaced/);
  assert.ok(d.inbox(lead).items.some((i) => i.kind === 'message' && i.text === 'hello'), 'the current session still gets it');
});

test('a project has one live lead, and a resumed one takes up its remainder', async (t) => {
  const { d, lead } = await program(t);
  d.project(lead, 'p1', 5, 'x');
  d.approveProject('p1');
  await d.spawn(lead, { name: 'pl1', brief: 'b', goal: 'g', project: 'p1' });
  await d.stop(lead, 'pl1');
  await d.spawn(lead, { name: 'pl2', brief: 'b', goal: 'g', project: 'p1' });
  await assert.rejects(d.resume(lead, 'pl1'), /already has a live lead, pl2/);
  await d.stop(lead, 'pl2');
  const before = d.state.agents[lead]!.delegated;
  await d.resume(lead, 'pl1');
  assert.equal(d.state.agents[lead]!.delegated, before, "the program lead's own headroom is untouched");
  assert.ok(Math.abs(agentByName(d.state, 'pl1')!.budget - 5) < 1e-9, 'pl1 holds the whole project again');
});

test('an agent that fails to resume after a restart: its supervisor hears, and messages wait for it', async (t) => {
  const { d, store, root, lead } = await program(t);
  await d.spawn(lead, { name: 'w1', brief: 'b', goal: 'g', budget: 1 });
  store.close();

  const fake = new Fake();
  fake.failResume.add('w1');
  const again = open(root, fake);
  await again.d.resumeAll();
  assert.equal(agentByName(again.d.state, 'w1')!.state, 'failed');
  assert.ok(to(again.d, 'lead').some((m) => /w1 failed to resume/.test(m)));
  assert.match(again.d.send(lead, ['w1'], 'while you were down'), /gets it if resumed/);

  fake.failResume.clear();
  await again.d.resume(lead, 'w1');
  const w1 = agentByName(again.d.state, 'w1')!.id;
  assert.ok(again.d.inbox(w1).items.some((i) => i.kind === 'message' && i.text === 'while you were down'));
  again.store.close();
});
