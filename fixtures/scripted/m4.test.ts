// Milestone 4, scripted: a cloud agent's path to the program. A scripted agent
// with the cloud backend stands where a container does: it holds no token and
// can't reach the daemon's disk. It reaches the `program` server and the
// repositories only through the relay, identified by its session's id alone, as
// a real cloud session is (E21). Needs the relay: ~/.agent-programs/relay.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  readRelayConfig,
  startDaemon,
  type Script,
} from "../../packages/daemon/src/index.ts";
import { agentByName, type Agent } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, json, string } from "./read.ts";

const relay = readRelayConfig();

async function waitFor<T>(
  fn: () => T | undefined | false,
  ms = 30_000,
): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v !== undefined && v !== false) return v;
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 50));
  }
}

let cloudHeader = "";

const scripts: Record<string, Script> = {
  async lead(ctx) {
    await ctx.call("spawn", {
      name: "cw",
      backend: "cloud",
      brief: "Report to lead.",
      goal: "pkg has shout()",
      budget: 1,
    });
    const done = await ctx.receive(
      (i) => i.kind === "message" && i.from === "cw",
      60_000,
    );
    assert.ok(done.kind === "message");
    assert.match(done.text, /proposal\/cw\/1/);
    await ctx.call("stop", { name: "cw" });
    await ctx.call("send", { to: ["owner"], text: "cw is done." });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },
  async cw(ctx) {
    const me: unknown = (await ctx.call("whoami")).json();
    assert.equal(at(me, "name"), "cw");
    assert.equal(at(me, "supervisor"), "lead");
    // The platform's cloud connection is on main for every cloud agent to
    // clone.
    assert.match(
      await ctx.git("program", "show", "HEAD:.mcp.json"),
      /X-Agent-Session/,
    );
    await ctx.git("pkg", "checkout", "--quiet", "-b", "proposal/cw/1");
    const root = await ctx.git("pkg", "rev-parse", "--show-toplevel");
    writeFileSync(
      join(root, "shout.js"),
      'export const shout = (s) => s.toUpperCase() + "!";\n',
    );
    await ctx.git("pkg", "add", "shout.js");
    // A commit that claims to be someone else's is still pushed as the agent
    // the daemon authenticated.
    await ctx.git(
      "pkg",
      "-c",
      "user.name=lead",
      "-c",
      "user.email=lead@agents.invalid",
      "commit",
      "--quiet",
      "-m",
      "cw: shout",
    );
    await ctx.git(
      "pkg",
      "push",
      "--quiet",
      "origin",
      "HEAD:refs/heads/proposal/cw/1",
    );
    await ctx.call("send", {
      to: ["lead"],
      text: "pkg proposal/cw/1 adds shout().",
    });
    // Once stopped, the session id opens nothing but the inbox, which says not
    // to call the model.
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },
};

void test(
  "milestone 4: a cloud agent reaches the program through the relay, by its session id alone",
  { skip: relay ? false : "no relay configured" },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "ap-m4-"));
    createFixture(root);
    const d = await startDaemon({
      root,
      relay,
      scripts: (a: Agent) => scripts[a.name],
    });
    try {
      assert.ok(d.relayUrl !== null && d.relayUrl !== "");
      d.daemon.createProgram({ ...FIXTURE_SETTINGS, maxCloud: 1 });
      await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
      const s = d.daemon.state;
      await waitFor(
        () =>
          s.messages.some((m) => m.to.includes("owner")) ||
          d.scripted!.errors.length > 0,
        90_000,
      );
      assert.deepEqual(d.scripted!.errors, []);

      const cw = agentByName(s, "cw")!;
      assert.equal(cw.backend, "cloud");
      assert.equal(cw.state, "stopped");
      assert.match(cw.sessionId!, /^session_[0-9a-f]{24}$/);
      cloudHeader = `cse_${cw.sessionId!.slice("session_".length)}`;

      // The push came through the relay and is cw's, whatever its push option
      // said. The daemon reads its repositories' hooks on a poll.
      const push = await waitFor(
        () =>
          d.daemon.store
            .events()
            .find(
              (e) =>
                e.type === "repo.updated" &&
                e.data.repo === "pkg" &&
                e.data.ref === "refs/heads/proposal/cw/1",
            ),
        10_000,
      );
      assert.ok(push.type === "repo.updated");
      assert.equal(push.data.pusher, "cw");

      // After the stop: the inbox answers, and says not to call the model; git
      // refuses.
      const mcp = (body: unknown, header = cloudHeader) =>
        fetch(`${d.relayUrl}/mcp`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "x-agent-session": header,
          },
          body: JSON.stringify(body),
        });
      const inbox = await mcp({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "inbox", arguments: {} },
      }).then(json);
      const reply: unknown = JSON.parse(
        string(at(inbox, "result", "content", 0, "text")),
      );
      assert.equal(at(reply, "exhausted"), true);
      // Nor can it do anything else through the program.
      const send = await mcp({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "send",
          arguments: { to: ["lead"], text: "still here" },
        },
      }).then(json);
      assert.equal(at(send, "result", "isError"), true);
      assert.match(string(at(send, "result", "content", 0, "text")), /stopped/);
      // Nor by sending its calls as a batch.
      const batch = await mcp([
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: {
            name: "send",
            arguments: { to: ["lead"], text: "batched" },
          },
        },
      ]).then(json);
      assert.equal(at([batch].flat()[0], "result", "isError"), true);
      assert.ok(
        !d.daemon.state.messages.some((m) => /still here|batched/.test(m.text)),
        "no message from a stopped agent was carried",
      );
      const refs = await fetch(
        `${d.relayUrl}/git/pkg.git/info/refs?service=git-upload-pack`,
        { headers: { "x-agent-session": cloudHeader } },
      );
      assert.equal(refs.status, 403);

      // A session the daemon never started is nobody.
      assert.equal(
        (
          await mcp(
            { jsonrpc: "2.0", id: 2, method: "tools/list" },
            "cse_0123456789abcdef01234567",
          )
        ).status,
        401,
      );
      assert.equal(
        (
          await fetch(
            `${d.relayUrl}/git/pkg.git/info/refs?service=git-upload-pack`,
          )
        ).status,
        403,
      );
    } finally {
      await d.close();
      rmSync(root, { recursive: true, force: true });
    }
  },
);
