// A live smoke test that an agent's shell commands get the agent's own
// temporary folder, inside the sandbox, rather than one shared with every
// session on the machine.
//
//   node fixtures/live/tmpdir-smoke.ts
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { startDaemon } from '../../packages/daemon/src/index.ts';
import { type Agent } from '../../packages/shared/src/index.ts';
import { FIXTURE_SETTINGS, createFixture } from '../setup.ts';

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const root = join(homedir(), '.agent-programs', 'runs', `tmpdir-smoke-${stamp}`);
mkdirSync(root, { recursive: true });
createFixture(root);
const until = async (fn: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !fn()) await new Promise((r) => setTimeout(r, 500));
  return fn();
};

const d = await startDaemon({ root });
d.daemon.createProgram(FIXTURE_SETTINGS);
const lead: Agent = {
  id: 'ag_probe_lead', name: 'probe-lead', role: 'program-lead', project: null, supervisor: 'owner', depth: 0,
  backend: 'scripted', sessionId: null, url: null, model: 'none', brief: '', goal: null, state: 'idle',
  budget: FIXTURE_SETTINGS.budget, spent: 0, delegated: 0, createdAt: new Date().toISOString(),
};
d.daemon.store.append('owner', { type: 'agent.spawned', data: { agent: lead } });
console.log(await d.daemon.spawn(lead.id, {
  name: 'w1', model: 'haiku', budget: 1,
  brief: 'You are w1; your supervisor is probe-lead. Run these two Bash commands, each exactly once, as two separate tool calls. First: `mkdir -p probe-cwd && cd probe-cwd`. Second: `pwd; echo "TMPDIR=$TMPDIR"; d=$(mktemp -d "$TMPDIR/x.XXXX") && touch "$d/f" && echo "made=$d"; node -e "console.log(\'node=\' + require(\'os\').tmpdir())"; ls /private/tmp/claude-501 >/dev/null 2>&1 && echo shared-readable || echo shared-closed`. Then send probe-lead one message with the second command\'s whole output, verbatim, and nothing else.',
  goal: 'probe-lead has the output of that command.',
}));
const reply = () => d.daemon.state.messages.find((m) => m.from === 'w1')?.text;
await until(() => !!reply(), 180_000);
const text = reply() ?? '';
console.log('w1 said:\n' + text);
const own = join(root, 'agents', 'w1', 'tmp');
// The first command's `cd` carrying to the second shows the shell still
// records its working directory, which it does in the shared folder.
const cwd = join(root, 'agents', 'w1', 'program', 'probe-cwd');
const ok = text.includes(`TMPDIR=${own}`) && text.includes(`made=${own}/`) && text.includes(`node=${own}`) && text.includes('shared-closed') && text.split('\n').some((l) => l.trim() === cwd);
console.log(ok ? 'PASS: the agent works in its own temporary folder' : `FAIL: expected everything under ${own}`);
await d.daemon.stopAll('smoke finished');
await d.close();
process.exit(ok ? 0 : 1);
