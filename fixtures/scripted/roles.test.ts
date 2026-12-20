// Programs founded from the template, and roles from the program repository:
// a session's guide is its role's file on main, the platform's part and the
// program's CLAUDE.md; a lead starts an agent in a role the program defines,
// and is refused one it doesn't; and a program founded before roles, with no
// roles/, keeps the platform's guides it started with.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  TEMPLATE,
  Workspace,
  git,
  startDaemon,
  type Script,
} from "../../packages/daemon/src/index.ts";
import type { Agent } from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, list } from "./read.ts";

const GUIDES = new URL("../../packages/daemon/guides/", import.meta.url)
  .pathname;
const PLATFORM = readFileSync(join(GUIDES, "platform.md"), "utf8").trim();

const DESIGNER = `---
description: Designs what people see, and judges it whole.
---

# Designing in a program

You design what people see. Look at every screen whole.
`;

/** Runs `scripts` against a fresh fixture program, its lead named `lead`, after `prepare` shapes its repository. */
async function program(
  scripts: Record<string, Script>,
  prepare?: (root: string) => void,
) {
  const root = mkdtempSync(join(tmpdir(), "ap-roles-"));
  createFixture(root);
  prepare?.(root);
  const d = await startDaemon({ root, scripts: (a: Agent) => scripts[a.name] });
  d.daemon.createProgram(FIXTURE_SETTINGS);
  return {
    root,
    d,
    async run(done: Promise<void>) {
      try {
        await d.daemon.startLead({
          name: "lead",
          brief: "Lead the program.",
          goal: "the test holds",
        });
        await Promise.race([
          done,
          new Promise((_, no) =>
            setTimeout(
              () =>
                no(
                  new Error(
                    `timed out; script errors: ${d.scripted!.errors.map((e) => `${e.agent}: ${String(e.error)}`).join("; ")}`,
                  ),
                ),
              120_000,
            ),
          ),
        ]);
        assert.deepEqual(d.scripted!.errors, []);
        return d.daemon.store.events();
      } finally {
        await d.close();
        rmSync(root, { recursive: true, force: true });
      }
    },
  };
}

function deferred(): {
  promise: Promise<void>;
  resolve: () => void;
  reject: (e: unknown) => void;
} {
  let resolve!: () => void, reject!: (e: unknown) => void;
  const promise = new Promise<void>((y, n) => {
    resolve = y;
    reject = n;
  });
  return { promise, resolve, reject };
}

void test("a program is founded from the template, with what the platform installs", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-found-"));
  try {
    const ws = createFixture(root);
    const bare = join(ws.repos, "program.git");
    const files = git(bare, "ls-tree", "-r", "--name-only", "main").split("\n");
    const template = git(TEMPLATE, "ls-files", ".").split("\n");
    for (const f of template)
      assert.ok(files.includes(f), `the template's ${f}`);
    assert.ok(
      files.includes("roles/worker.md") &&
        files.includes("START.md") &&
        files.includes("charters/software.md"),
    );
    // The charter written from the owner's purpose, under the template's CLAUDE.md.
    assert.match(
      git(bare, "show", "main:CHARTER.md"),
      /^# Charter: the pkg program/,
    );
    assert.equal(
      git(bare, "show", "main:CLAUDE.md"),
      readFileSync(join(TEMPLATE, "CLAUDE.md"), "utf8").trim(),
    );
    // The program-mod and its settings, for cloud sessions.
    for (const f of [
      ".claude/settings.json",
      ".claude/cloud.sh",
      ".claude-plugin/marketplace.json",
      "plugins/program-mod/hooks/register.ts",
    ])
      assert.ok(files.includes(f), f);
    assert.equal(
      git(bare, "log", "--format=%s", "main"),
      "program: founded from the template",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a lead starts an agent in a role the program defines, and its session loads that role from main", async () => {
  const done = deferred();
  const designerSaw = deferred();
  let clone = "";
  const scripts: Record<string, Script> = {
    async lead(ctx) {
      try {
        // The lead's own guide: its role, the platform's part, the roles it can choose from, and CLAUDE.md.
        const own = (await ctx.call("guide")).text;
        assert.match(own, /^# Leading a program/);
        assert.ok(own.includes(PLATFORM));
        assert.match(own, /\*\*Your role\*\* is `program-lead`/);
        assert.match(own, /- `worker`: Does one piece of a project's work/);
        assert.match(
          own,
          /# The program's instructions[\s\S]*# Charter: the pkg program/,
        );
        assert.equal(
          at((await ctx.call("whoami")).json(), "role"),
          "program-lead",
        );

        // A role the program doesn't define is refused, naming those it does.
        const refused = await ctx.call("spawn", {
          name: "des",
          role: "designer",
          brief: "b",
          goal: "g",
          budget: 1,
        });
        assert.ok(refused.isError);
        assert.match(
          refused.text,
          /Refused \(role\): there is no roles\/designer\.md on main/,
        );
        assert.match(refused.text, /worker \(Does one piece/);

        // The lead adds the role to main, and starts an agent in it.
        writeFileSync(join(clone, "roles", "designer.md"), DESIGNER);
        await ctx.git("program", "add", "roles/designer.md");
        await ctx.git("program", "commit", "-q", "-m", "roles: a designer");
        await ctx.git("program", "push", "-q", "origin", "main");
        assert.match(
          (
            await ctx.call("spawn", {
              name: "des",
              role: "designer",
              brief: "Design.",
              goal: "g",
              budget: 1,
            })
          ).text,
          /Started des \(designer,/,
        );
        assert.match(
          (
            await ctx.call("spawn", {
              name: "wk",
              brief: "Work.",
              goal: "g",
              budget: 1,
            })
          ).text,
          /Started wk \(worker,/,
        );
        const status: unknown = (await ctx.call("status")).json();
        assert.deepEqual(
          list(at(status, "reports")).map((r) => [
            at(r, "name"),
            at(r, "role"),
          ]),
          [
            ["des", "designer"],
            ["wk", "worker"],
          ],
        );

        // A change to the role on main reaches the agent's next composed prompt.
        await designerSaw.promise;
        writeFileSync(
          join(clone, "roles", "designer.md"),
          DESIGNER.replace(
            "Look at every screen whole.",
            "Look at every screen whole, in both themes.",
          ),
        );
        await ctx.git(
          "program",
          "commit",
          "-q",
          "-am",
          "roles: designers look at both themes",
        );
        await ctx.git("program", "push", "-q", "origin", "main");
        await ctx.call("send", {
          to: ["des"],
          text: "roles/designer.md changed",
        });
        await ctx.receive((i) => i.kind === "message" && i.from === "des");
        done.resolve();
      } catch (err) {
        done.reject(err);
        throw err;
      }
    },
    async des(ctx) {
      try {
        const guide = (await ctx.call("guide")).text;
        // The role's text without its front matter, then the platform's part.
        assert.ok(
          guide.startsWith(
            "# Designing in a program\n\nYou design what people see. Look at every screen whole.\n\n# The platform",
          ),
          guide.slice(0, 200),
        );
        assert.ok(!guide.includes("description:"));
        assert.ok(guide.includes(PLATFORM));
        assert.match(guide, /\*\*Your role\*\* is `designer`/);
        // Above the depth limit, it may start reports, so it's shown the roles, its own among them.
        assert.match(
          guide,
          /The roles a report can be started in:\n(- .*\n)*- `designer`: Designs what people see, and judges it whole\./,
        );
        assert.equal(at((await ctx.call("whoami")).json(), "role"), "designer");
        designerSaw.resolve();
        await ctx.receive((i) => i.kind === "message" && i.from === "lead");
        assert.match((await ctx.call("guide")).text, /in both themes/);
        await ctx.call("send", { to: ["lead"], text: "seen" });
      } catch (err) {
        done.reject(err);
        throw err;
      }
    },
    async wk(ctx) {
      assert.match((await ctx.call("guide")).text, /^# Working in a program/);
    },
  };
  const p = await program(scripts);
  clone = join(p.root, "agents", "lead", "program");
  const events = await p.run(done.promise);
  const refusals = events.filter((e) => e.type === "gate.refused");
  assert.deepEqual(
    refusals.map((e) => e.type === "gate.refused" && e.data.limit),
    ["role"],
  );
});

void test("a program without roles/ keeps the platform's guides", async () => {
  const done = deferred();
  const scripts: Record<string, Script> = {
    async lead(ctx) {
      try {
        const own = (await ctx.call("guide")).text;
        assert.ok(
          own.startsWith(
            readFileSync(
              join(GUIDES, "without-roles", "program-lead.md"),
              "utf8",
            ),
          ),
        );
        assert.ok(!own.includes(PLATFORM));
        const refused = await ctx.call("spawn", {
          name: "des",
          role: "designer",
          brief: "b",
          goal: "g",
          budget: 1,
        });
        assert.match(
          refused.text,
          /Refused \(role\): this program has no roles\/ on main/,
        );
        assert.match(
          (
            await ctx.call("spawn", {
              name: "wk",
              brief: "Work.",
              goal: "g",
              budget: 1,
            })
          ).text,
          /Started wk \(worker,/,
        );
        assert.match(
          (
            await ctx.call("spawn", {
              name: "wk2",
              role: "worker",
              brief: "Work.",
              goal: "g",
              budget: 1,
            })
          ).text,
          /Started wk2 \(worker,/,
        );
        await ctx.receive((i) => i.kind === "message" && i.from === "wk");
        done.resolve();
      } catch (err) {
        done.reject(err);
        throw err;
      }
    },
    async wk(ctx) {
      // Exactly as before: the platform's worker guide, then the program's instructions.
      const worker = readFileSync(
        join(GUIDES, "without-roles", "worker.md"),
        "utf8",
      );
      const guide = (await ctx.call("guide")).text;
      assert.ok(
        guide.startsWith(
          `${worker}\n\n# The program's instructions (CLAUDE.md on main of the program repository)\n\n`,
        ),
      );
      await ctx.call("send", { to: ["lead"], text: "ok" });
    },
    async wk2() {},
  };
  // A program founded before roles: its main has no roles/.
  const p = await program(scripts, (root) => {
    const work = mkdtempSync(join(tmpdir(), "ap-oldprogram-"));
    try {
      git(work, "clone", "-q", join(root, "repos", "program.git"), ".");
      git(work, "rm", "-q", "-r", "roles");
      git(
        work,
        "-c",
        "user.name=owner",
        "-c",
        "user.email=owner@agents.invalid",
        "commit",
        "-q",
        "-m",
        "a program from before roles",
      );
      git(work, "push", "-q", "origin", "main");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
  await p.run(done.promise);
});

void test("a program that has written only some roles keeps the platform's guide for the rest", async () => {
  const done = deferred();
  const scripts: Record<string, Script> = {
    async lead(ctx) {
      try {
        // roles/ has only product-lead.md: the lead keeps the platform's guide.
        const own = (await ctx.call("guide")).text;
        assert.ok(
          own.startsWith(
            readFileSync(
              join(GUIDES, "without-roles", "program-lead.md"),
              "utf8",
            ),
          ),
        );
        assert.match(
          (
            await ctx.call("spawn", {
              name: "pl",
              role: "product-lead",
              brief: "Own the product.",
              goal: "g",
              budget: 1,
            })
          ).text,
          /Started pl/,
        );
        await ctx.receive((i) => i.kind === "message" && i.from === "pl");
        done.resolve();
      } catch (err) {
        done.reject(err);
        throw err;
      }
    },
    async pl(ctx) {
      const guide = (await ctx.call("guide")).text;
      assert.ok(
        guide.startsWith("# Leading the product"),
        "the program-defined role loads from main",
      );
      await ctx.call("send", { to: ["lead"], text: "ok" });
    },
  };
  const p = await program(scripts, (root) => {
    const work = mkdtempSync(join(tmpdir(), "ap-partialroles-"));
    try {
      git(work, "clone", "-q", join(root, "repos", "program.git"), ".");
      git(work, "rm", "-q", "-r", "roles");
      mkdirSync(join(work, "roles"));
      writeFileSync(
        join(work, "roles", "product-lead.md"),
        "---\ndescription: Owns the product.\n---\n# Leading the product\n\nDecide what gets built.\n",
      );
      git(work, "add", "-A");
      git(
        work,
        "-c",
        "user.name=owner",
        "-c",
        "user.email=owner@agents.invalid",
        "commit",
        "-q",
        "-m",
        "a product lead, before the other roles",
      );
      git(work, "push", "-q", "origin", "main");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });
  await p.run(done.promise);
});

void test("a commit's roles and instructions are read from git once, and a new commit's afresh", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-readonce-"));
  try {
    createFixture(root);
    const repo = join(root, "repos", "program.git");
    const objects = join(repo, "objects");
    const ws = new Workspace(root);
    const first = ws.main()!;
    assert.equal(first, git(repo, "rev-parse", "main"));
    const read = (commit: string) => ({
      roles: ws.roles(commit),
      role: ws.role("worker", commit),
      context: ws.programContext(commit),
    });
    const was = read(first);
    assert.notEqual(was.role, null);
    // With its objects out of reach git can answer nothing, so this is what was kept.
    renameSync(objects, `${objects}-aside`);
    assert.deepEqual(read(first), was);
    renameSync(`${objects}-aside`, objects);

    const work = join(root, "work");
    mkdirSync(work);
    git(work, "clone", "-q", repo, ".");
    writeFileSync(join(work, "roles", "worker.md"), "# Working, changed\n");
    git(
      work,
      "-c",
      "user.name=owner",
      "-c",
      "user.email=owner@agents.invalid",
      "commit",
      "-qam",
      "a changed role",
    );
    git(work, "push", "-q", "origin", "main");
    const second = ws.main()!;
    assert.notEqual(second, first);
    assert.equal(ws.role("worker", second), "# Working, changed\n");
    // Packed, main has no file of its own.
    git(repo, "pack-refs", "--all");
    assert.equal(ws.main(), second);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a program that keeps its roles in a deliverable works in those, and the record says at which commit", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-roleselsewhere-"));
  createFixture(root);
  const bare = join(root, "repos", "product.git");
  const work = mkdtempSync(join(tmpdir(), "ap-roleselsewhere-work-"));
  const commit = (message: string) => {
    git(work, "add", "-A");
    git(
      work,
      "-c",
      "user.name=owner",
      "-c",
      "user.email=owner@agents.invalid",
      "commit",
      "-q",
      "-m",
      message,
    );
    git(work, "push", "-q", "origin", "HEAD:main");
  };
  git(root, "init", "-q", "--bare", "-b", "main", bare);
  git(work, "init", "-q", "-b", "main");
  git(work, "remote", "add", "origin", bare);
  mkdirSync(join(work, "roles"));
  writeFileSync(
    join(work, "roles", "program-lead.md"),
    "# Leading, as the product keeps it\n",
  );
  writeFileSync(join(work, "roles", "designer.md"), DESIGNER);
  commit("the roles");
  const d = await startDaemon({
    root,
    rolesRepo: "product",
    scripts: () => async () => {},
  });
  try {
    d.daemon.createProgram(FIXTURE_SETTINGS);
    const lead = await d.daemon.startLead({
      name: "lead",
      brief: "Lead the program.",
      goal: "the test holds",
    });
    const guide = d.daemon.guide(lead.id);
    assert.ok(guide.startsWith("# Leading, as the product keeps it"));
    assert.ok(guide.includes("`roles/program-lead.md` on `main` of product"));
    assert.ok(guide.includes("- `designer`: Designs what people see"));
    assert.ok(
      !guide.includes("`worker`:"),
      "the program repository's own roles are not offered",
    );
    const served = () =>
      d.daemon.store
        .events()
        .flatMap((e) => (e.type === "prompt.composed" ? [e.data] : []));
    assert.deepEqual(served().at(-1)!.roles, {
      repo: "product",
      commit: git(bare, "rev-parse", "main"),
    });
    assert.equal(
      served().at(-1)!.commit,
      git(join(root, "repos", "program.git"), "rev-parse", "main"),
    );
    writeFileSync(
      join(work, "roles", "program-lead.md"),
      "# Leading, changed\n",
    );
    commit("a changed role");
    assert.ok(d.daemon.guide(lead.id).startsWith("# Leading, changed"));
    assert.equal(
      served().at(-1)!.roles?.commit,
      git(bare, "rev-parse", "main"),
    );
  } finally {
    await d.daemon.stopAll("test finished");
    await d.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  }
});
