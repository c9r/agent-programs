// Milestone 2, scripted: the repository loop. Workers propose on proposal
// branches, project leads merge into project branches and send merge requests
// up, the program lead curates main and notifies only the leads a merge
// concerns, and projects merge main back. In both the program repository and
// the deliverable, through real bare repositories and their post-receive hooks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  startDaemon,
  git,
  type Script,
  type ScriptContext,
} from "../../packages/daemon/src/index.ts";
import {
  agentByName,
  branchOf,
  notifiedOf,
  updatesTo,
  type Agent,
  type EventOf,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { messageText } from "./read.ts";

/** The next message, as the session reads it. */
async function next(ctx: ScriptContext): Promise<{ text: string }> {
  const i = await ctx.receive((i) => i.kind === "message");
  return { text: `Message from ${i.from}:\n\n${messageText(i)}` };
}

const from = (name: string) => (i: { kind: string; from: string }) =>
  i.kind === "message" && i.from === name;
const sha = (ctx: ScriptContext, repo: string) =>
  ctx.git(repo, "rev-parse", "HEAD");

/** Writes a file in the agent's clone, commits it and pushes the branch. */
async function propose(
  ctx: ScriptContext,
  repo: string,
  branch: string,
  base: string,
  file: string,
  body: string,
): Promise<string> {
  await ctx.git(repo, "fetch", "--quiet", "origin");
  await ctx.git(repo, "checkout", "--quiet", "-B", branch, `origin/${base}`);
  const root = await ctx.git(repo, "rev-parse", "--show-toplevel");
  writeFileSync(join(root, file), body);
  await ctx.git(repo, "add", file);
  await ctx.git(repo, "commit", "--quiet", "-m", `${ctx.agent.name}: ${file}`);
  // Under the agent's own name, from its own git config, as in any repository it makes.
  assert.equal(
    await ctx.git(repo, "log", "-1", "--format=%an <%ae>"),
    `${ctx.agent.name} <${ctx.agent.name}@agents.invalid>`,
  );
  await ctx.git(repo, "push", "--quiet", "origin", `HEAD:refs/heads/${branch}`);
  return await sha(ctx, repo);
}

/**
 * Records a note on the agent's project branch of the program repository, as
 * workers do as they go: committed and pushed straight to the branch.
 */
async function record(
  ctx: ScriptContext,
  branch: string,
  file: string,
  body: string,
): Promise<string> {
  await ctx.git("program", "fetch", "--quiet", "origin");
  await ctx.git(
    "program",
    "checkout",
    "--quiet",
    "-B",
    branch,
    `origin/${branch}`,
  );
  const root = await ctx.git("program", "rev-parse", "--show-toplevel");
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), body);
  await ctx.git("program", "add", file);
  await ctx.git(
    "program",
    "commit",
    "--quiet",
    "-m",
    `${ctx.agent.name}: ${file}`,
  );
  assert.equal(
    await ctx.git("program", "log", "-1", "--format=%an"),
    ctx.agent.name,
  );
  await ctx.git(
    "program",
    "push",
    "--quiet",
    "origin",
    `HEAD:refs/heads/${branch}`,
  );
  return await sha(ctx, "program");
}

/** Merges `source` into `target` in the agent's clone and pushes `target`. */
async function merge(
  ctx: ScriptContext,
  repo: string,
  target: string,
  source: string,
): Promise<string> {
  await ctx.git(repo, "fetch", "--quiet", "origin");
  await ctx.git(repo, "checkout", "--quiet", "-B", target, `origin/${target}`);
  await ctx.git(
    repo,
    "merge",
    "--quiet",
    "--no-ff",
    "-m",
    `${ctx.agent.name}: merge ${source} into ${target}`,
    `origin/${source}`,
  );
  await ctx.git(repo, "push", "--quiet", "origin", `HEAD:refs/heads/${target}`);
  return await sha(ctx, repo);
}

function projectLead(project: string, worker: string, repos: string[]): Script {
  return async (ctx) => {
    for (const repo of ["program", "pkg"])
      await ctx.git(
        repo,
        "push",
        "--quiet",
        "origin",
        `origin/main:refs/heads/project/${project}`,
      );
    await ctx.call("spawn", {
      name: worker,
      brief: `Report to ${ctx.agent.name}. Record your work on project/${project} of the program repository as you go.`,
      goal: "proposed",
      budget: 1,
    });
    const mr = await ctx.receive(from(worker));
    // The worker's code comes as a proposal to review; its notes are already
    // on the project's branch of the program repository, where the program
    // lead pulls them without being asked.
    assert.match(messageText(mr), new RegExp(`pkg proposal/${worker}/1`));
    const merged = await merge(
      ctx,
      "pkg",
      `project/${project}`,
      `proposal/${worker}/1`,
    );
    await ctx.call("send", {
      to: ["lead"],
      text: `merge request: pkg project/${project} at ${merged.slice(0, 7)}`,
    });
    // When the program lead says main moved, merge it back into the project
    // branch.
    const note = await ctx.receive(from("lead"));
    for (const repo of repos)
      await merge(ctx, repo, `project/${project}`, "main");
    await ctx.call("send", {
      to: ["lead"],
      text: `${project}: merged main back (${messageText(note).slice(0, 40)})`,
    });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  };
}

const scripts: Record<string, Script> = {
  async lead(ctx) {
    for (const p of ["strings", "numbers"])
      await ctx.call("project", { name: p, budget: 4, purpose: p });
    await next(ctx);
    for (const p of ["strings", "numbers"]) {
      assert.match(
        (
          await ctx.call("spawn", {
            name: `${p}-lead`,
            project: p,
            brief: "b",
            goal: "g",
          })
        ).text,
        /Started/,
      );
    }
    // Curate main as each merge request for code arrives, pulling the
    // project's branch of the program repository too, as the lead does
    // periodically; and tell only the project it concerns.
    for (let i = 0; i < 2; i++) {
      const mr = messageText(
        await ctx.receive(
          (m) => m.kind === "message" && /merge request/.test(m.text),
        ),
      );
      const project = /project\/(\w+)/.exec(mr)?.[1];
      assert.ok(project !== undefined, mr);
      const landed: string[] = [];
      for (const repo of project === "strings" ? ["program", "pkg"] : ["pkg"]) {
        landed.push(
          `${repo}@${(await merge(ctx, repo, "main", `project/${project}`)).slice(0, 7)}`,
        );
      }
      await ctx.call("send", {
        to: [`${project}-lead`],
        text: `merged project/${project} into main: ${landed.join(" ")}. Merge main back.`,
      });
    }
    await ctx.receive(from("strings-lead"));
    await ctx.receive(from("numbers-lead"));
    await ctx.call("send", {
      to: ["owner"],
      text: "Both projects are on main.",
    });
  },
  "strings-lead": projectLead("strings", "s1", ["pkg", "program"]),
  "numbers-lead": projectLead("numbers", "n1", ["pkg"]),
  async s1(ctx) {
    // Notes on the project's branch as the work goes, before and after it.
    await record(
      ctx,
      "project/strings",
      "projects/strings/notebooks/slugify.md",
      "# slugify\n\n## 2026-12-09, s1\n\nLowercase, trim, runs of anything else become one dash.\n",
    );
    const a = await propose(
      ctx,
      "pkg",
      "proposal/s1/1",
      "project/strings",
      "src/slugify.ts",
      'export const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-");\n',
    );
    await record(
      ctx,
      "project/strings",
      "projects/strings/STATUS.md",
      `# strings\n\nslugify is proposed as pkg ${a.slice(0, 7)}, waiting on review.\n`,
    );
    await ctx.call("send", {
      to: ["strings-lead"],
      text: `merge request: pkg proposal/s1/1 @${a.slice(0, 7)}`,
    });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },
  async n1(ctx) {
    const a = await propose(
      ctx,
      "pkg",
      "proposal/n1/1",
      "project/numbers",
      "src/clamp.ts",
      "export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));\n",
    );
    await ctx.call("send", {
      to: ["numbers-lead"],
      text: `merge request: pkg proposal/n1/1 @${a.slice(0, 7)}`,
    });
    await new Promise((r) => ctx.signal.addEventListener("abort", r));
  },
};

void test("milestone 2: the repository loop", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-m2-"));
  const ws = createFixture(root);
  const d = await startDaemon({ root, scripts: (a: Agent) => scripts[a.name] });
  const s = d.daemon.state;
  const until = async (fn: () => boolean, ms = 180_000) => {
    const end = Date.now() + ms;
    while (!fn()) {
      if (Date.now() > end) {
        const tail = d.daemon.store
          .events()
          .slice(-12)
          .map((e) => `${e.type} ${JSON.stringify(e.data).slice(0, 160)}`);
        throw new Error(
          `timed out; script errors: ${d.scripted!.errors.map((e) => `${e.agent}: ${String(e.error)}`).join("; ")}\nlast events:\n${tail.join("\n")}`,
        );
      }
      await new Promise((r) => setTimeout(r, 25));
    }
  };
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    await d.daemon.startLead({ name: "lead", brief: "b", goal: "g" });
    await until(
      () =>
        s.projects.strings !== undefined && s.projects.numbers !== undefined,
    );
    d.daemon.approveProject("strings");
    d.daemon.approveProject("numbers");
    d.daemon.say("Approved both.");
    await until(() => s.messages.some((m) => m.to.includes("owner")));
    await new Promise((r) => setTimeout(r, 700)); // the last pushes reach the log
    assert.deepEqual(d.scripted!.errors, []);

    const events = d.daemon.store.events();
    const name = (id: string) => s.agents[id]?.name ?? id;

    // Every push was seen by the hooks and attributed to the agent that made
    // it.
    const pushes = events
      .filter((e): e is EventOf<"repo.updated"> => e.type === "repo.updated")
      .map((e) => `${e.data.repo}:${branchOf(e.data.ref)}:${e.data.pusher}`);
    for (const p of [
      "pkg:proposal/s1/1:s1",
      "program:project/strings:s1",
      "pkg:proposal/n1/1:n1",
      "pkg:project/strings:strings-lead",
      "program:project/strings:strings-lead",
      "pkg:project/numbers:numbers-lead",
      "pkg:main:lead",
      "program:main:lead",
    ]) {
      assert.ok(
        pushes.includes(p),
        `missing push ${p}; saw ${pushes.join(", ")}`,
      );
    }
    for (const e of events)
      if (e.type === "repo.updated") assert.equal(name(e.actor), e.data.pusher);

    // Each merge into main notified exactly the project it concerned.
    const mainMerges = updatesTo(events, "pkg", "main");
    assert.equal(mainMerges.length, 2);
    for (const u of mainMerges) {
      const project = u.data.subject!.match(/project\/(\w+)/)![1];
      assert.deepEqual(notifiedOf(events, u), [`${project}-lead`]);
    }
    assert.deepEqual(
      notifiedOf(events, updatesTo(events, "program", "main")[0]!),
      ["strings-lead"],
    );

    // main holds both projects' work; each project branch merged main back.
    const files = (repo: string, ref: string) =>
      git(
        join(ws.repos, `${repo}.git`),
        "ls-tree",
        "-r",
        "--name-only",
        ref,
      ).split("\n");
    assert.ok(
      files("pkg", "main").includes("src/slugify.ts") &&
        files("pkg", "main").includes("src/clamp.ts"),
    );
    assert.ok(
      files("program", "main").includes("projects/strings/STATUS.md") &&
        files("program", "main").includes(
          "projects/strings/notebooks/slugify.md",
        ),
    );
    assert.ok(
      !files("program", "main").includes("src/slugify.ts"),
      "the deliverable stays out of the program repository",
    );
    // Each project lead merged back the main it was told about: its branch
    // holds that commit in every repository the merge landed in. (Only the
    // project that landed second sees the other's work: the first merged main
    // back before the second landed, and wasn't told again.)
    const told = s.messages.filter(
      (m) => m.from === "lead" && /^merged project\//.test(m.text),
    );
    assert.equal(told.length, 2);
    for (const m of told) {
      const project = m.text.match(/project\/(\w+)/)![1]!;
      for (const [, repo, at] of m.text.matchAll(/(\w+)@([0-9a-f]{7})/g)) {
        git(
          join(ws.repos, `${repo}.git`),
          "merge-base",
          "--is-ancestor",
          at!,
          `project/${project}`,
        );
      }
    }
    assert.ok(
      agentByName(s, "s1")!.supervisor === agentByName(s, "strings-lead")!.id,
    );
  } finally {
    await d.daemon.stopAll("test over");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});
