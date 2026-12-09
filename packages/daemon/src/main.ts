#!/usr/bin/env node
// Starts the daemon for one program and prints the owner's login link.
//   node packages/daemon/src/main.ts --root ~/.agent-programs/<program> [--agent-port N] [--owner-port N]
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import { startDaemon } from './index.ts';

const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    'agent-port': { type: 'string', default: '7701' },
    'owner-port': { type: 'string', default: '7702' },
  },
});
const root = (values.root ?? `${homedir()}/.agent-programs/default`).replace(/^~/, homedir());
const d = await startDaemon({ root, agentPort: Number(values['agent-port']), ownerPort: Number(values['owner-port']) });
console.log(JSON.stringify({ root, ownerUrl: d.ownerUrl, mcpUrl: d.mcpUrl, ownerToken: d.ownerToken, login: d.loginUrl() }));

let closing = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    if (closing) return;
    closing = true;
    await d.close();
    process.exit(0);
  });
}
