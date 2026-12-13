// What every live run shares: a fresh program on the fixture, a daemon on the
// real backends, a log of the platform's events as they happen, the owner's
// side played by the script, and the run's record kept in fixtures/runs/.
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  startDaemon,
  type RelayConfig,
  type RunningDaemon,
} from "../../packages/daemon/src/index.ts";
import {
  agentByName,
  branchOf,
  type ProgramEvent,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { toolJson, whoami } from "./read.ts";

export interface Run {
  name: string;
  root: string;
  d: RunningDaemon;
  t0: number;
  /** An agent's name, or the principal, for an id. */
  name_(id: string): string;
  events(): ProgramEvent[];
  until(fn: () => boolean, ms: number): Promise<boolean>;
}

export async function begin(
  milestone: string,
  settings = FIXTURE_SETTINGS,
  relay: RelayConfig | null = null,
): Promise<Run> {
  const name = `${milestone}-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
  const root = join(homedir(), ".agent-programs", "runs", name);
  mkdirSync(root, { recursive: true });
  createFixture(root);
  const d = await startDaemon({ root, relay });
  const t0 = Date.now();
  const name_ = (id: string) => d.daemon.state.agents[id]?.name ?? id;
  d.daemon.store.subscribe((e) => {
    if (
      e.type === "usage.metered" ||
      e.type === "inbox.delivered" ||
      e.type === "agent.state" ||
      e.type === "agent.session"
    )
      return;
    const text =
      e.type === "message.sent"
        ? `${name_(e.actor)} -> ${e.data.to.join(",")}: ${e.data.text}`
        : e.type === "repo.updated"
          ? `${e.data.repo} ${branchOf(e.data.ref)} ${e.data.after.slice(0, 7)} by ${e.data.pusher}: ${e.data.subject}`
          : JSON.stringify(e.data);
    console.log(
      `${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s`,
      e.type.padEnd(16),
      name_(e.actor).padEnd(14),
      text.replace(/\s+/g, " ").slice(0, 280),
    );
  });
  d.daemon.createProgram(settings);
  return {
    name,
    root,
    d,
    t0,
    name_,
    events: () => d.daemon.store.events(),
    async until(fn, ms) {
      const end = Date.now() + ms;
      while (Date.now() < end && !fn())
        await new Promise((r) => setTimeout(r, 2000));
      return fn();
    },
  };
}

/**
 * Every agent's whoami, asked as the agent would: with its token for a local
 * agent, and through the relay by its session id for a cloud agent. What it
 * should say comes from the raw event log, not the platform's own state, which
 * whoami answers from: each agent's supervisor is whoever made the call that
 * spawned it, as the daemon authenticated it, until a reassignment moves it.
 */
export async function checkWhoami(
  run: Run,
): Promise<{ allCorrect: boolean; wrong: string[] }> {
  const { d } = run;
  const store = d.daemon.store;
  const supervisor = new Map<string, string>();
  const names = new Map<string, string>([["owner", "owner"]]);
  for (const e of run.events()) {
    if (e.type === "agent.spawned") {
      supervisor.set(e.data.agent.id, e.actor);
      names.set(e.data.agent.id, e.data.agent.name);
    }
    if (e.type === "agent.reassigned") supervisor.set(e.data.id, e.data.to);
  }
  const wrong: string[] = [];
  for (const [id, sup] of supervisor) {
    const a = d.daemon.state.agents[id]!;
    const client = new Client({ name: "check", version: "0" });
    const relayUrl = d.relayUrl;
    const sessionId = a.sessionId;
    const cloud =
      a.backend === "cloud" &&
      relayUrl !== null &&
      relayUrl !== "" &&
      sessionId !== null &&
      sessionId !== "";
    const url = cloud ? `${relayUrl}/mcp` : d.mcpUrl;
    const headers: Record<string, string> = cloud
      ? {
          "X-Agent-Session": `cse_${sessionId.slice(sessionId.indexOf("_") + 1)}`,
        }
      : { Authorization: `Bearer ${store.tokenFor(a.id)}` };
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        requestInit: { headers },
      }),
    );
    const ans = whoami(
      toolJson(await client.callTool({ name: "whoami", arguments: {} })),
    );
    await client.close();
    const reports = [...supervisor]
      .filter(([, s]) => s === id)
      .map(([r]) => names.get(r)!)
      .sort();
    if (
      ans.name !== names.get(id) ||
      ans.supervisor !== names.get(sup) ||
      JSON.stringify(ans.reports.sort()) !== JSON.stringify(reports)
    )
      wrong.push(names.get(id)!);
  }
  return { allCorrect: wrong.length === 0, wrong };
}

/** Keeps the run's event log and summary in fixtures/runs/, and stops the daemon. */
export async function finish(
  run: Run,
  summary: Record<string, unknown>,
  ok: boolean,
): Promise<never> {
  const out = new URL("../runs/", import.meta.url).pathname;
  const s = run.d.daemon.state;
  const full = {
    run: run.name,
    root: run.root,
    finished: ok,
    minutes: Math.round((Date.now() - run.t0) / 600) / 100,
    agents: Object.values(s.agents).map(
      (a) =>
        `${a.name} (${a.role}, ${a.model}, ${a.backend}${a.project !== null && a.project !== "" ? `, ${a.project}` : ""}) under ${a.supervisor === "owner" ? "owner" : run.name_(a.supervisor)}: ${a.state}, $${a.spent.toFixed(3)}`,
    ),
    messagesToOwner: s.messages
      .filter((m) => m.to.includes("owner"))
      .map((m) => `${m.from}: ${m.text}`),
    ownerActions: run
      .events()
      .filter((e) => e.actor === "owner")
      .map((e) => e.type),
    totalSpend:
      Math.round(
        Object.values(s.agents).reduce((t, a) => t + a.spent, 0) * 1000,
      ) / 1000,
    ...summary,
  };
  console.log(JSON.stringify(full, null, 2));
  mkdirSync(out, { recursive: true });
  writeFileSync(
    join(out, `${run.name}.jsonl`),
    run
      .events()
      .map((e) => JSON.stringify(e))
      .join("\n") + "\n",
  );
  writeFileSync(
    join(out, `${run.name}.summary.json`),
    JSON.stringify(full, null, 2) + "\n",
  );
  await run.d.close();
  process.exit(ok ? 0 : 1);
}

export { agentByName };
