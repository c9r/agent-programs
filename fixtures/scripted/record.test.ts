// What the record keeps for a later reader, an eval above all: who typed each
// of the owner's acts; what the owner typed straight into a session; which
// role and charter each session was given; and agents' transcripts, kept with
// the program after Claude Code cleans its own up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store, Transcripts, git, keptTranscripts, projectFolder, startDaemon, type Script } from '../../packages/daemon/src/index.ts';
import { frontMatter } from '../../packages/daemon/src/roles.ts';
import { transcript } from '../../packages/daemon/src/views.ts';
import { programLead, type Agent, type EventOf, type ProgramEvent, type TranscriptRef } from '../../packages/shared/src/index.ts';
import { FIXTURE_SETTINGS, createFixture } from '../setup.ts';

/** A lead that does nothing but wait to be stopped. */
const idle: Script = (ctx) => new Promise<void>((r) => ctx.signal.addEventListener('abort', () => r()));

const BRIEF = 'Lead the program.';

async function program(opts: { transcripts?: string } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ap-record-'));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle, ...opts });
  d.daemon.createProgram(FIXTURE_SETTINGS);
  await d.daemon.startLead({ name: 'lead', brief: BRIEF, goal: 'the test holds' });
  return { root, d };
}

function messages(events: ProgramEvent[]): Array<EventOf<'message.sent'>> {
  return events.filter((e): e is EventOf<'message.sent'> => e.type === 'message.sent' && e.actor === 'owner');
}

test("every act of the owner's says how it reached the platform, and so who typed it", async () => {
  const { root, d } = await program();
  try {
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${d.ownerUrl}/api${path}`, {
      method: 'POST', headers: { authorization: `Bearer ${d.ownerToken}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
    });
    // A script running the daemon, with a name and without one.
    d.daemon.say('from the harness');
    d.daemon.say('battery: 32 of 32 pass', 'battery');
    // A tool holding the owner's token, such as the owner's own Claude Code
    // session, with a name and without one.
    assert.equal((await post('/lead/say', { text: 'a tool, unnamed' })).status, 200);
    assert.equal((await post('/lead/say', { text: 'the owner says: hold the queue', via: 'owner-session' })).status, 200);
    // The owner's UI, in a browser, which marks its own requests same-origin.
    assert.equal((await post('/lead/say', { text: 'typed in the UI' }, { 'sec-fetch-site': 'same-origin', origin: d.ownerUrl })).status, 200);
    // A steer from a tool.
    assert.equal((await post('/lead/goal', { condition: 'a new goal' })).status, 200);

    const events = d.daemon.store.events();
    const said = messages(events).map((e) => ({ text: e.data.text, via: e.data.via, source: e.source }));
    assert.deepEqual(said, [
      { text: 'from the harness', via: 'script', source: { channel: 'script' } },
      { text: 'battery: 32 of 32 pass', via: 'battery', source: { channel: 'script', name: 'battery' } },
      { text: 'a tool, unnamed', via: 'owner API', source: { channel: 'api' } },
      { text: 'the owner says: hold the queue', via: 'owner-session', source: { channel: 'api', name: 'owner-session' } },
      { text: 'typed in the UI', via: undefined, source: { channel: 'ui' } },
    ]);
    // Every event the owner is the actor of carries it, the program's
    // creation and the lead's start included; no one else's does.
    for (const e of events) assert.equal(e.actor === 'owner', e.source !== undefined, `${e.type} by ${e.actor}`);
    const steer = events.filter((e) => e.type === 'goal.set' && e.actor === 'owner').at(-1)!;
    assert.deepEqual(steer.source, { channel: 'api' });
    assert.deepEqual(events.find((e) => e.type === 'program.created')!.source, { channel: 'script' });

    // The state's messages say the same, so the UI reads only the owner's
    // own words as the owner's.
    const own = d.daemon.state.messages.filter((m) => m.from === 'owner' && !m.via).map((m) => m.text);
    assert.deepEqual(own, ['typed in the UI']);
    assert.deepEqual(d.daemon.state.messages.filter((m) => m.from === 'owner').map((m) => m.channel), ['script', 'script', 'api', 'api', 'ui']);

    // And they outlive a restart.
    await d.daemon.stopAll('test finished');
    await d.close();
    const store = new Store(join(root, 'daemon.db'));
    assert.deepEqual(store.events().slice(0, events.length).map((e) => e.source), events.map((e) => e.source));
    store.close();
  } finally {
    await d.close().catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});

test('a log from before the record of channels opens, and records them from then on', () => {
  const root = mkdtempSync(join(tmpdir(), 'ap-record-old-'));
  try {
    const path = join(root, 'daemon.db');
    const db = new DatabaseSync(path);
    db.exec('CREATE TABLE events (seq INTEGER PRIMARY KEY, ts TEXT NOT NULL, type TEXT NOT NULL, actor TEXT NOT NULL, data TEXT NOT NULL)');
    db.prepare('INSERT INTO events (seq, ts, type, actor, data) VALUES (1, ?, ?, ?, ?)').run('2026-12-09T00:00:00.000Z', 'program.created', 'owner', JSON.stringify({ settings: FIXTURE_SETTINGS }));
    db.close();
    const store = new Store(path);
    assert.equal(store.state.settings?.name, FIXTURE_SETTINGS.name);
    assert.equal(store.events()[0]!.source, undefined);
    store.append('owner', { type: 'settings.changed', data: { settings: { ...FIXTURE_SETTINGS, budget: 30 } } });
    assert.deepEqual(store.events()[1]!.source, { channel: 'script' });
    store.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('each session records the commit of main its role and charter were read at, when what it was given changes', async () => {
  const { root, d } = await program();
  try {
    const lead = programLead(d.daemon.state)!;
    const bare = join(root, 'repos', 'program.git');
    const served = () => d.daemon.store.events().filter((e): e is EventOf<'prompt.composed'> => e.type === 'prompt.composed');

    const first = d.daemon.guide(lead.id);
    d.daemon.guide(lead.id);
    assert.equal(served().length, 1, 'the same guide again is not recorded again');
    const [one] = served();
    assert.equal(one!.actor, lead.id);
    assert.equal(one!.data.role, 'program-lead');
    assert.equal(one!.data.commit, git(bare, 'rev-parse', 'main'));
    assert.match(one!.data.platform ?? '', /^[0-9a-f]{40}(\+modified)?$/);
    assert.match(one!.data.digest, /^[0-9a-f]{16}$/);
    // The commit shows again exactly the role and charter the session had.
    assert.ok(first.startsWith(frontMatter(git(bare, 'show', `${one!.data.commit}:roles/program-lead.md`)).body.trim()), 'the role, at that commit');
    assert.ok(first.includes(git(bare, 'show', `${one!.data.commit}:CHARTER.md`).trim()), 'the charter, through CLAUDE.md, at that commit');

    // A commit to main that changes nothing the lead is given isn't recorded;
    // one that changes its role is.
    const work = mkdtempSync(join(tmpdir(), 'ap-record-work-'));
    try {
      git(work, 'clone', '--quiet', bare, '.');
      writeFileSync(join(work, 'NOTES.md'), 'notes\n');
      git(work, 'add', '.');
      git(work, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'notes');
      git(work, 'push', '--quiet', 'origin', 'main');
      d.daemon.guide(lead.id);
      assert.equal(served().length, 1, 'main moved, but the guide is the same');

      appendFileSync(join(work, 'roles', 'program-lead.md'), '\nA line the program added.\n');
      git(work, 'commit', '--quiet', '-am', 'the lead role gains a line');
      git(work, 'push', '--quiet', 'origin', 'main');
      const changed = d.daemon.guide(lead.id);
      assert.ok(changed.includes('A line the program added.'));
      assert.equal(served().length, 2);
      const [, two] = served();
      assert.equal(two!.data.commit, git(bare, 'rev-parse', 'main'));
      assert.notEqual(two!.data.digest, one!.data.digest);
      assert.match(git(bare, 'show', `${two!.data.commit}:roles/program-lead.md`), /A line the program added\./);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }

    // A new session records what it is given, though its last one had it.
    await d.daemon.stopAll('restart');
    await d.daemon.resumeLead();
    d.daemon.guide(lead.id);
    assert.equal(served().length, 3);
    assert.equal(served()[2]!.data.digest, served()[1]!.data.digest);
  } finally {
    await d.daemon.stopAll('test finished');
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

/** A line of a Claude Code transcript. */
function entry(fields: Record<string, unknown>): string {
  return JSON.stringify({ isSidechain: false, timestamp: '2026-12-01T10:00:00.000Z', ...fields }) + '\n';
}

const user = (uuid: string, ts: string, text: unknown, origin?: unknown, more: Record<string, unknown> = {}) =>
  entry({ type: 'user', uuid, timestamp: ts, message: { role: 'user', content: text }, ...(origin ? { origin } : {}), ...more });

test("agents' transcripts are kept with the program, and what the owner typed into a session reaches the log", async () => {
  const projects = mkdtempSync(join(tmpdir(), 'ap-record-projects-'));
  const { root, d } = await program({ transcripts: projects });
  let open = d;
  try {
    const lead = programLead(d.daemon.state)!;
    const folder = projectFolder(realpathSync(join(root, 'agents', 'lead', 'program')));
    const own = join(projects, folder);
    const worktree = join(projects, `${folder}--claude-worktrees-plan`);
    // Another agent's folder whose name starts with the lead's: never the lead's.
    const decoy = join(projects, `${folder}-program`);
    for (const dir of [own, worktree, decoy, join(own, lead.sessionId!, 'subagents')]) mkdirSync(dir, { recursive: true });

    // The lead's current session, as the log names it.
    const s1id = lead.sessionId!;
    const s1 = join(own, `${s1id}.jsonl`);
    writeFileSync(s1, [
      user('u-brief', '2026-12-01T10:00:00.000Z', BRIEF, { kind: 'human' }, { promptSource: 'typed' }),
      entry({ type: 'assistant', uuid: 'a1', message: { role: 'assistant', content: [{ type: 'text', text: 'On it.' }] } }),
      user('u-plugin', '2026-12-01T10:01:00.000Z', 'Message from the owner, through the mod', { kind: 'plugin', name: 'program-mod', asUser: true }),
      user('u-tool', '2026-12-01T10:02:00.000Z', [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }], { kind: 'human' }),
      user('u-meta', '2026-12-01T10:03:00.000Z', 'Stop hook feedback', { kind: 'human' }, { isMeta: true }),
      user('u-rc1', '2026-12-01T10:04:00.000Z', 'You acted as a message passer again.', { kind: 'human' }, { promptSource: 'queued' }),
      user('u-compact', '2026-12-01T10:05:00.000Z', 'This session is being continued', { kind: 'human' }, { isCompactSummary: true }),
      user('u-rc2', '2026-12-01T10:06:00.000Z', [{ type: 'text', text: 'Look at this page.' }, { type: 'image', source: {} }], { kind: 'bridge' }),
    ].join(''));
    writeFileSync(join(own, s1id, 'subagents', 'agent-x.jsonl'), entry({ type: 'assistant', uuid: 'sub1' }));
    // A resumed session's transcript repeats what came before it.
    writeFileSync(join(worktree, 's2.jsonl'), user('u-rc1', '2026-12-01T10:04:00.000Z', 'You acted as a message passer again.', { kind: 'human' }, { promptSource: 'queued' })
      + user('u-rc3', '2026-12-01T10:30:00.000Z', 'Global singleton durable objects are a problem.', { kind: 'human' }, { promptSource: 'queued' }));
    writeFileSync(join(decoy, 's9.jsonl'), user('u-other', '2026-12-01T10:07:00.000Z', 'Not for the lead.', { kind: 'human' }));
    // The owner's words through the platform, between the typed ones.
    d.daemon.say('Through the platform.');

    await d.keepTranscripts();
    const kept = keptTranscripts(root, 'lead');
    // Kept by hard link: the same file under the program's folder, at no cost in disk.
    assert.equal(statSync(join(kept, `${s1id}.jsonl`)).ino, statSync(s1).ino);
    assert.equal(readFileSync(join(kept, 's2.jsonl'), 'utf8'), readFileSync(join(worktree, 's2.jsonl'), 'utf8'));
    assert.ok(existsSync(join(kept, s1id, 'subagents', 'agent-x.jsonl')), "a session's subagents are kept with it");
    assert.ok(!existsSync(join(kept, 's9.jsonl')), "another agent's folder isn't the lead's");
    // The log names where each session's transcript is kept, once.
    const named = () => d.daemon.store.events().filter((e): e is EventOf<'transcript.kept'> => e.type === 'transcript.kept').map((e) => [e.actor, e.data.id, e.data.sessionId, e.data.path]);
    assert.equal(named().length, 2);
    assert.deepEqual(new Set(named().map((n) => n[3])), new Set([`transcripts/lead/${s1id}.jsonl`, 'transcripts/lead/s2.jsonl']));
    assert.ok(named().every((n) => n[0] === 'daemon' && n[1] === lead.id));

    const typed = () => messages(d.daemon.store.events()).filter((e) => e.data.inSession);
    assert.deepEqual(typed().map((e) => [e.data.text, e.data.inSession!.sessionId, e.data.inSession!.uuid, e.source?.channel, e.data.to]), [
      ['You acted as a message passer again.', s1id, 'u-rc1', 'session', ['lead']],
      ['Look at this page.\n[image]', s1id, 'u-rc2', 'session', ['lead']],
      ['Global singleton durable objects are a problem.', 's2', 'u-rc3', 'session', ['lead']],
    ]);
    assert.ok(typed().every((e) => e.data.via === undefined), 'the owner typed them');
    // In the session already: nothing to deliver.
    assert.ok(!d.daemon.state.inbox[lead.id]!.some((i) => i.kind === 'message' && i.text.includes('message passer')));
    // In the state's messages at the time they were typed, before the one the
    // platform carried just now.
    const conversation = d.daemon.state.messages.filter((m) => m.from === 'owner').map((m) => m.text);
    assert.deepEqual(conversation, ['You acted as a message passer again.', 'Look at this page.\n[image]', 'Global singleton durable objects are a problem.', 'Through the platform.']);

    // What a transcript gains is read up to its last complete line; a line
    // still being written waits until it is complete.
    const later = user('u-rc4', '2026-12-01T11:00:00.000Z', 'Be mindful of D1 limits.', { kind: 'human' });
    const more = user('u-rc5', '2026-12-01T11:01:00.000Z', 'And of its write rate.', { kind: 'human' });
    appendFileSync(s1, later + more.slice(0, 20));
    await d.keepTranscripts();
    assert.deepEqual(typed().map((e) => e.data.inSession!.uuid), ['u-rc1', 'u-rc2', 'u-rc3', 'u-rc4']);
    appendFileSync(s1, more.slice(20));
    await d.keepTranscripts();
    assert.equal(readFileSync(join(kept, `${s1id}.jsonl`), 'utf8'), readFileSync(s1, 'utf8'));
    assert.deepEqual(typed().map((e) => e.data.inSession!.uuid), ['u-rc1', 'u-rc2', 'u-rc3', 'u-rc4', 'u-rc5']);

    // Once Claude Code has cleaned its own copy up, the platform's remains,
    // and the owner's view of the transcript reads it.
    rmSync(own, { recursive: true, force: true });
    await d.keepTranscripts();
    assert.ok(existsSync(join(kept, `${s1id}.jsonl`)));
    const view = transcript(root, d.daemon.state.agents[lead.id]!);
    assert.ok(view.some((t) => t.kind === 'user' && t.text === 'You acted as a message passer again.'));

    // A restart reads nothing twice.
    await d.daemon.stopAll('restart');
    await d.close();
    open = await startDaemon({ root, scripts: () => idle, transcripts: projects });
    await open.keepTranscripts();
    assert.equal(messages(open.daemon.store.events()).filter((e) => e.data.inSession).length, 5);
    assert.equal(open.daemon.store.events().filter((e) => e.type === 'transcript.kept').length, 2);
  } finally {
    await open.daemon.stopAll('test finished');
    await open.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(projects, { recursive: true, force: true });
  }
});

test('where links can\'t be made, transcripts are copied as they grow, and a replaced one is set aside', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ap-record-copy-'));
  const projects = mkdtempSync(join(tmpdir(), 'ap-record-projects-'));
  try {
    const agent = { name: 'w1', backend: 'local', brief: 'Do the work.' } as Agent;
    mkdirSync(join(root, 'agents', 'w1', 'program'), { recursive: true });
    const own = join(projects, projectFolder(realpathSync(join(root, 'agents', 'w1', 'program'))));
    mkdirSync(own, { recursive: true });
    const typed: TranscriptRef[] = [];
    const kept: string[] = [];
    const keeper = new Transcripts(root, { kept: (_a, _s, path) => kept.push(path), typed: (_a, _t, at) => typed.push(at) }, { projects, links: false });
    const src = join(own, 'ss.jsonl');
    const one = user('c1', '2026-12-01T10:00:00.000Z', 'first', { kind: 'human' });
    const two = user('c2', '2026-12-01T10:01:00.000Z', 'second', { kind: 'human' });
    writeFileSync(src, one + two.slice(0, 10));
    await keeper.keep([agent]);
    const dst = join(keptTranscripts(root, 'w1'), 'ss.jsonl');
    assert.notEqual(statSync(dst).ino, statSync(src).ino, 'a copy');
    assert.equal(readFileSync(dst, 'utf8'), one, 'up to the last complete line');
    appendFileSync(src, two.slice(10));
    await keeper.keep([agent]);
    assert.equal(readFileSync(dst, 'utf8'), one + two);
    assert.deepEqual(typed.map((t) => t.uuid), ['c1', 'c2']);
    // A shorter file under the same name was rewritten: what was kept is set aside, not lost.
    const tmp = join(own, 'new');
    writeFileSync(tmp, two);
    renameSync(tmp, src);
    await keeper.keep([agent]);
    assert.equal(readFileSync(dst, 'utf8'), two);
    const aside = readdirSync(keptTranscripts(root, 'w1')).filter((f) => f.startsWith('ss.jsonl.'));
    assert.equal(aside.length, 1);
    assert.equal(readFileSync(join(keptTranscripts(root, 'w1'), aside[0]!), 'utf8'), one + two);
    assert.ok(kept.every((p) => p === 'transcripts/w1/ss.jsonl'));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(projects, { recursive: true, force: true });
  }
});
