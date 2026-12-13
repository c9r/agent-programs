#!/usr/bin/env node
// Starts the daemon for one program and prints the owner's login link.
//   node packages/daemon/src/main.ts --root ~/.agent-programs/<program> [--fixture] [--agent-port N] [--owner-port N]
// --fixture seeds an empty root with the test program: its repositories and
// settings. With ~/.agent-programs/relay.json present, the program can run
// cloud agents.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { readRelayConfig, startDaemon } from "./index.ts";

const { values } = parseArgs({
  options: {
    root: { type: "string" },
    fixture: { type: "boolean", default: false },
    "agent-port": { type: "string", default: "7701" },
    "owner-port": { type: "string", default: "7702" },
  },
});
const root = (values.root ?? `${homedir()}/.agent-programs/default`).replace(
  /^~/,
  homedir(),
);
const fresh = !existsSync(join(root, "daemon.db"));
if (values.fixture && fresh) {
  const { createFixture } = await import("../../../fixtures/setup.ts");
  createFixture(root);
}
const d = await startDaemon({
  root,
  agentPort: Number(values["agent-port"]),
  ownerPort: Number(values["owner-port"]),
  relay: readRelayConfig(),
});
if (values.fixture && fresh) {
  const { FIXTURE_SETTINGS } = await import("../../../fixtures/setup.ts");
  d.daemon.createProgram(FIXTURE_SETTINGS);
}
console.log(
  `program at ${root}${d.relayUrl !== null ? `\ncloud agents reach it at ${d.relayUrl}` : ""}\nowner UI: ${d.loginUrl()}\n(the link works once; pnpm ui opens the UI signed in at any time)`,
);

let closing = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    if (closing) return;
    closing = true;
    void d.close().then(() => process.exit(0));
  });
}
