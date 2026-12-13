// What the record keeps for a later reader, an eval above all: who typed each
// of the owner's acts; what the owner typed straight into a session; which
// role and charter each session was given; and agents' transcripts, kept with
// the program after Claude Code cleans its own up.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Store,
  Transcripts,
  git,
  keptTranscripts,
  projectFolder,
  startDaemon,
  type Script,
} from "../../packages/daemon/src/index.ts";
import { frontMatter } from "../../packages/daemon/src/roles.ts";
import { transcript } from "../../packages/daemon/src/views.ts";
import {
  programLead,
  type Agent,
  type EventOf,
  type ProgramEvent,
  type TranscriptRef,
} from "../../packages/shared/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";
import { at, record } from "./read.ts";

/** A lead that does nothing but wait to be stopped. */
const idle: Script = (ctx) =>
  new Promise<void>((r) => ctx.signal.addEventListener("abort", () => r()));

const BRIEF = "Lead the program.";

async function program(opts: { transcripts?: string } = {}) {
  const root = mkdtempSync(join(tmpdir(), "ap-record-"));
  createFixture(root);
  const d = await startDaemon({ root, scripts: () => idle, ...opts });
  d.daemon.createProgram(FIXTURE_SETTINGS);
  await d.daemon.startLead({
    name: "lead",
    brief: BRIEF,
    goal: "the test holds",
  });
  return { root, d };
}

function messages(events: ProgramEvent[]): Array<EventOf<"message.sent">> {
  return events.filter(
    (e): e is EventOf<"message.sent"> =>
      e.type === "message.sent" && e.actor === "owner",
  );
}

void test("every act of the owner's says how it reached the platform, and so who typed it", async () => {
  const { root, d } = await program();
  try {
    const post = (
      path: string,
      body: unknown,
      headers: Record<string, string> = {},
    ) =>
      fetch(`${d.ownerUrl}/api${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${d.ownerToken}`,
          "content-type": "application/json",
          ...headers,
        },
        body: JSON.stringify(body),
      });
    // A script running the daemon, with a name and without one.
    d.daemon.say("from the harness");
    d.daemon.say("battery: 32 of 32 pass", "battery");
    // A tool holding the owner's token, such as the owner's own Claude Code
    // session, with a name and without one.
    assert.equal(
      (await post("/lead/say", { text: "a tool, unnamed" })).status,
      200,
    );
    assert.equal(
      (
        await post("/lead/say", {
          text: "the owner says: hold the queue",
          via: "owner-session",
        })
      ).status,
      200,
    );
    // The owner's UI, in a browser, which marks its own requests same-origin.
    assert.equal(
      (
        await post(
          "/lead/say",
          { text: "typed in the UI" },
          { "sec-fetch-site": "same-origin", origin: d.ownerUrl },
        )
      ).status,
      200,
    );
    // A steer from a tool.
    assert.equal(
      (await post("/lead/goal", { condition: "a new goal" })).status,
      200,
    );

    const events = d.daemon.store.events();
    const said = messages(events).map((e) => ({
      text: e.data.text,
      via: e.data.via,
      source: e.source,
    }));
    assert.deepEqual(said, [
      {
        text: "from the harness",
        via: "script",
        source: { channel: "script" },
      },
      {
        text: "battery: 32 of 32 pass",
        via: "battery",
        source: { channel: "script", name: "battery" },
      },
      { text: "a tool, unnamed", via: "owner API", source: { channel: "api" } },
      {
        text: "the owner says: hold the queue",
        via: "owner-session",
        source: { channel: "api", name: "owner-session" },
      },
      { text: "typed in the UI", via: undefined, source: { channel: "ui" } },
    ]);
    // Every event the owner is the actor of carries it, the program's
    // creation and the lead's start included; no one else's does.
    for (const e of events)
      assert.equal(
        e.actor === "owner",
        e.source !== undefined,
        `${e.type} by ${e.actor}`,
      );
    const steer = events
      .filter((e) => e.type === "goal.set" && e.actor === "owner")
      .at(-1)!;
    assert.deepEqual(steer.source, { channel: "api" });
    assert.deepEqual(events.find((e) => e.type === "program.created")!.source, {
      channel: "script",
    });

    // The state's messages say the same, so the UI reads only the owner's
    // own words as the owner's.
    const own = d.daemon.state.messages
      .filter(
        (m) => m.from === "owner" && (m.via === undefined || m.via === ""),
      )
      .map((m) => m.text);
    assert.deepEqual(own, ["typed in the UI"]);
    assert.deepEqual(
      d.daemon.state.messages
        .filter((m) => m.from === "owner")
        .map((m) => m.channel),
      ["script", "script", "api", "api", "ui"],
    );

    // And they outlive a restart.
    await d.daemon.stopAll("test finished");
    await d.close();
    const store = new Store(join(root, "daemon.db"));
    assert.deepEqual(
      store
        .events()
        .slice(0, events.length)
        .map((e) => e.source),
      events.map((e) => e.source),
    );
    store.close();
  } finally {
    await d.close().catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});

void test("a log from before the record of channels opens, and records them from then on", () => {
  const root = mkdtempSync(join(tmpdir(), "ap-record-old-"));
  try {
    const path = join(root, "daemon.db");
    const db = new DatabaseSync(path);
    db.exec(
      "CREATE TABLE events (seq INTEGER PRIMARY KEY, ts TEXT NOT NULL, type TEXT NOT NULL, actor TEXT NOT NULL, data TEXT NOT NULL)",
    );
    db.prepare(
      "INSERT INTO events (seq, ts, type, actor, data) VALUES (1, ?, ?, ?, ?)",
    ).run(
      "2026-12-09T00:00:00.000Z",
      "program.created",
      "owner",
      JSON.stringify({ settings: FIXTURE_SETTINGS }),
    );
    db.close();
    const store = new Store(path);
    assert.equal(store.state.settings?.name, FIXTURE_SETTINGS.name);
    assert.equal(store.events()[0]!.source, undefined);
    store.append("owner", {
      type: "settings.changed",
      data: { settings: { ...FIXTURE_SETTINGS, budget: 30 } },
    });
    assert.deepEqual(store.events()[1]!.source, { channel: "script" });
    store.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("each session records the commit of main its role and charter were read at, when what it was given changes", async () => {
  const { root, d } = await program();
  try {
    const lead = programLead(d.daemon.state)!;
    const bare = join(root, "repos", "program.git");
    const served = () =>
      d.daemon.store
        .events()
        .filter(
          (e): e is EventOf<"prompt.composed"> => e.type === "prompt.composed",
        );

    const first = d.daemon.guide(lead.id);
    d.daemon.guide(lead.id);
    assert.equal(
      served().length,
      1,
      "the same guide again is not recorded again",
    );
    const [one] = served();
    assert.equal(one!.actor, lead.id);
    assert.equal(one!.data.role, "program-lead");
    assert.equal(one!.data.commit, git(bare, "rev-parse", "main"));
    assert.match(one!.data.platform ?? "", /^[0-9a-f]{40}(\+modified)?$/);
    assert.match(one!.data.digest, /^[0-9a-f]{16}$/);
    // The commit shows again exactly the role and charter the session had.
    assert.ok(
      first.startsWith(
        frontMatter(
          git(bare, "show", `${one!.data.commit}:roles/program-lead.md`),
        ).body.trim(),
      ),
      "the role, at that commit",
    );
    assert.ok(
      first.includes(
        git(bare, "show", `${one!.data.commit}:CHARTER.md`).trim(),
      ),
      "the charter, through CLAUDE.md, at that commit",
    );

    // A commit to main that changes nothing the lead is given isn't recorded;
    // one that changes its role is.
    const work = mkdtempSync(join(tmpdir(), "ap-record-work-"));
    try {
      git(work, "clone", "--quiet", bare, ".");
      writeFileSync(join(work, "NOTES.md"), "notes\n");
      git(work, "add", ".");
      git(
        work,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "--quiet",
        "-m",
        "notes",
      );
      git(work, "push", "--quiet", "origin", "main");
      d.daemon.guide(lead.id);
      assert.equal(served().length, 1, "main moved, but the guide is the same");

      appendFileSync(
        join(work, "roles", "program-lead.md"),
        "\nA line the program added.\n",
      );
      git(work, "commit", "--quiet", "-am", "the lead role gains a line");
      git(work, "push", "--quiet", "origin", "main");
      const changed = d.daemon.guide(lead.id);
      assert.ok(changed.includes("A line the program added."));
      assert.equal(served().length, 2);
      const [, two] = served();
      assert.equal(two!.data.commit, git(bare, "rev-parse", "main"));
      assert.notEqual(two!.data.digest, one!.data.digest);
      assert.match(
        git(bare, "show", `${two!.data.commit}:roles/program-lead.md`),
        /A line the program added\./,
      );
    } finally {
      rmSync(work, { recursive: true, force: true });
    }

    // A new session records what it is given, though its last one had it.
    await d.daemon.stopAll("restart");
    await d.daemon.resumeLead();
    d.daemon.guide(lead.id);
    assert.equal(served().length, 3);
    assert.equal(served()[2]!.data.digest, served()[1]!.data.digest);
  } finally {
    await d.daemon.stopAll("test finished");
    await d.close();
    rmSync(root, { recursive: true, force: true });
  }
});

/** A line of a Claude Code transcript. */
function entry(fields: Record<string, unknown>): string {
  return (
    JSON.stringify({
      isSidechain: false,
      timestamp: "2026-12-01T10:00:00.000Z",
      ...fields,
    }) + "\n"
  );
}

const user = (
  uuid: string,
  ts: string,
  text: unknown,
  origin?: unknown,
  more: Record<string, unknown> = {},
) =>
  entry({
    type: "user",
    uuid,
    timestamp: ts,
    message: { role: "user", content: text },
    ...(origin === undefined ? {} : { origin }),
    ...more,
  });

void test("agents' transcripts are kept with the program, and what the owner typed into a session reaches the log", async () => {
  const projects = mkdtempSync(join(tmpdir(), "ap-record-projects-"));
  const { root, d } = await program({ transcripts: projects });
  let open = d;
  try {
    const lead = programLead(d.daemon.state)!;
    const folder = projectFolder(
      realpathSync(join(root, "agents", "lead", "program")),
    );
    const own = join(projects, folder);
    const worktree = join(projects, `${folder}--claude-worktrees-plan`);
    // Another agent's folder whose name starts with the lead's: never the lead's.
    const decoy = join(projects, `${folder}-program`);
    for (const dir of [
      own,
      worktree,
      decoy,
      join(own, lead.sessionId!, "subagents"),
    ])
      mkdirSync(dir, { recursive: true });

    // The lead's current session, as the log names it.
    const s1id = lead.sessionId!;
    const s1 = join(own, `${s1id}.jsonl`);
    writeFileSync(
      s1,
      [
        user(
          "u-brief",
          "2026-12-01T10:00:00.000Z",
          BRIEF,
          { kind: "human" },
          { promptSource: "typed" },
        ),
        entry({
          type: "assistant",
          uuid: "a1",
          message: {
            role: "assistant",
            content: [{ type: "text", text: "On it." }],
          },
        }),
        user(
          "u-plugin",
          "2026-12-01T10:01:00.000Z",
          "Message from the owner, through the mod",
          { kind: "plugin", name: "program-mod", asUser: true },
        ),
        user(
          "u-tool",
          "2026-12-01T10:02:00.000Z",
          [{ type: "tool_result", tool_use_id: "t", content: "ok" }],
          { kind: "human" },
        ),
        user(
          "u-meta",
          "2026-12-01T10:03:00.000Z",
          "Stop hook feedback",
          { kind: "human" },
          { isMeta: true },
        ),
        user(
          "u-rc1",
          "2026-12-01T10:04:00.000Z",
          "You acted as a message passer again.",
          { kind: "human" },
          { promptSource: "queued" },
        ),
        user(
          "u-compact",
          "2026-12-01T10:05:00.000Z",
          "This session is being continued",
          { kind: "human" },
          { isCompactSummary: true },
        ),
        user(
          "u-rc2",
          "2026-12-01T10:06:00.000Z",
          [
            { type: "text", text: "Look at this page." },
            { type: "image", source: {} },
          ],
          { kind: "bridge" },
        ),
      ].join(""),
    );
    writeFileSync(
      join(own, s1id, "subagents", "agent-x.jsonl"),
      entry({ type: "assistant", uuid: "sub1" }),
    );
    // A resumed session's transcript repeats what came before it.
    writeFileSync(
      join(worktree, "s2.jsonl"),
      user(
        "u-rc1",
        "2026-12-01T10:04:00.000Z",
        "You acted as a message passer again.",
        { kind: "human" },
        { promptSource: "queued" },
      ) +
        user(
          "u-rc3",
          "2026-12-01T10:30:00.000Z",
          "Global singleton durable objects are a problem.",
          { kind: "human" },
          { promptSource: "queued" },
        ),
    );
    writeFileSync(
      join(decoy, "s9.jsonl"),
      user("u-other", "2026-12-01T10:07:00.000Z", "Not for the lead.", {
        kind: "human",
      }),
    );
    // The owner's words through the platform, between the typed ones.
    d.daemon.say("Through the platform.");

    await d.keepTranscripts();
    const kept = keptTranscripts(root, "lead");
    // Kept by hard link: the same file under the program's folder, at no cost in disk.
    assert.equal(statSync(join(kept, `${s1id}.jsonl`)).ino, statSync(s1).ino);
    assert.equal(
      readFileSync(join(kept, "s2.jsonl"), "utf8"),
      readFileSync(join(worktree, "s2.jsonl"), "utf8"),
    );
    assert.ok(
      existsSync(join(kept, s1id, "subagents", "agent-x.jsonl")),
      "a session's subagents are kept with it",
    );
    assert.ok(
      !existsSync(join(kept, "s9.jsonl")),
      "another agent's folder isn't the lead's",
    );
    // The log names where each session's transcript is kept, once.
    const named = () =>
      d.daemon.store
        .events()
        .filter(
          (e): e is EventOf<"transcript.kept"> => e.type === "transcript.kept",
        )
        .map((e) => [e.actor, e.data.id, e.data.sessionId, e.data.path]);
    assert.equal(named().length, 2);
    assert.deepEqual(
      new Set(named().map((n) => n[3])),
      new Set([`transcripts/lead/${s1id}.jsonl`, "transcripts/lead/s2.jsonl"]),
    );
    assert.ok(named().every((n) => n[0] === "daemon" && n[1] === lead.id));

    const typed = () =>
      messages(d.daemon.store.events()).filter((e) => e.data.inSession);
    assert.deepEqual(
      typed().map((e) => [
        e.data.text,
        e.data.inSession!.sessionId,
        e.data.inSession!.uuid,
        e.source?.channel,
        e.data.to,
      ]),
      [
        [
          "You acted as a message passer again.",
          s1id,
          "u-rc1",
          "session",
          ["lead"],
        ],
        ["Look at this page.\n[image]", s1id, "u-rc2", "session", ["lead"]],
        [
          "Global singleton durable objects are a problem.",
          "s2",
          "u-rc3",
          "session",
          ["lead"],
        ],
      ],
    );
    assert.ok(
      typed().every((e) => e.data.via === undefined),
      "the owner typed them",
    );
    // In the session already: nothing to deliver.
    assert.ok(
      !d.daemon.state.inbox[lead.id]!.some(
        (i) => i.kind === "message" && i.text.includes("message passer"),
      ),
    );
    // In the state's messages at the time they were typed, before the one the
    // platform carried just now.
    const conversation = d.daemon.state.messages
      .filter((m) => m.from === "owner")
      .map((m) => m.text);
    assert.deepEqual(conversation, [
      "You acted as a message passer again.",
      "Look at this page.\n[image]",
      "Global singleton durable objects are a problem.",
      "Through the platform.",
    ]);

    // What a transcript gains is read up to its last complete line; a line
    // still being written waits until it is complete.
    const later = user(
      "u-rc4",
      "2026-12-01T11:00:00.000Z",
      "Be mindful of D1 limits.",
      { kind: "human" },
    );
    const more = user(
      "u-rc5",
      "2026-12-01T11:01:00.000Z",
      "And of its write rate.",
      { kind: "human" },
    );
    appendFileSync(s1, later + more.slice(0, 20));
    await d.keepTranscripts();
    assert.deepEqual(
      typed().map((e) => e.data.inSession!.uuid),
      ["u-rc1", "u-rc2", "u-rc3", "u-rc4"],
    );
    appendFileSync(s1, more.slice(20));
    await d.keepTranscripts();
    assert.equal(
      readFileSync(join(kept, `${s1id}.jsonl`), "utf8"),
      readFileSync(s1, "utf8"),
    );
    assert.deepEqual(
      typed().map((e) => e.data.inSession!.uuid),
      ["u-rc1", "u-rc2", "u-rc3", "u-rc4", "u-rc5"],
    );

    // Once Claude Code has cleaned its own copy up, the platform's remains,
    // and the owner's view of the transcript reads it.
    rmSync(own, { recursive: true, force: true });
    await d.keepTranscripts();
    assert.ok(existsSync(join(kept, `${s1id}.jsonl`)));
    const view = transcript(root, d.daemon.state.agents[lead.id]!);
    assert.ok(
      view.some(
        (t) =>
          t.kind === "user" &&
          t.text === "You acted as a message passer again.",
      ),
    );

    // A restart reads nothing twice.
    await d.daemon.stopAll("restart");
    await d.close();
    open = await startDaemon({
      root,
      scripts: () => idle,
      transcripts: projects,
    });
    await open.keepTranscripts();
    assert.equal(
      messages(open.daemon.store.events()).filter((e) => e.data.inSession)
        .length,
      5,
    );
    assert.equal(
      open.daemon.store.events().filter((e) => e.type === "transcript.kept")
        .length,
      2,
    );
  } finally {
    await open.daemon.stopAll("test finished");
    await open.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(projects, { recursive: true, force: true });
  }
});

/** A model's response, as Claude Code writes it: one entry per content block, each with the request's id. */
const reply = (
  uuid: string,
  ts: string,
  content: unknown[],
  more: Record<string, unknown> = {},
) =>
  entry({
    type: "assistant",
    uuid,
    timestamp: ts,
    requestId: `req_${uuid}`,
    message: { role: "assistant", model: "claude-haiku-5-5", content },
    ...more,
  });

/** A prompt taken into a running turn, as Claude Code writes it once the turn takes it in. */
const queued = (uuid: string, ts: string, prompt: string, origin: unknown) =>
  entry({
    type: "attachment",
    uuid,
    timestamp: ts,
    attachment: {
      type: "queued_command",
      prompt,
      origin,
      commandMode: "prompt",
      timestamp: ts,
    },
  });

const MOD = { kind: "plugin", name: "program-mod" };

void test("both sides of the owner's conversation with the lead, when each was sent, and whether the model was given each message", async () => {
  const projects = mkdtempSync(join(tmpdir(), "ap-record-projects-"));
  const { root, d } = await program({ transcripts: projects });
  let open = d;
  try {
    const lead = programLead(d.daemon.state)!;
    const own = join(
      projects,
      projectFolder(realpathSync(join(root, "agents", "lead", "program"))),
    );
    mkdirSync(own, { recursive: true });
    const file = join(own, `${lead.sessionId}.jsonl`);

    // What the platform carries: the owner's words through the UI, a steer,
    // and a later steer; the program-mod takes the first two in, as it does
    // once `prompt.submit` resolves.
    d.daemon.say("Hold the queue until the release.");
    d.daemon.steer("ship 1.0");
    const items = () => d.daemon.state.inbox[lead.id]!;
    const said = items().find((i) => i.kind === "message");
    const goal = items().find(
      (i) => i.kind === "goal" && i.condition === "ship 1.0",
    );
    d.daemon.ack(lead.id, [said!.id, goal!.id]);
    d.daemon.steer("ship 1.1");
    const late = items().find(
      (i) => i.kind === "goal" && i.condition === "ship 1.1",
    )!;
    d.daemon.ack(lead.id, [late.id]);
    assert.deepEqual(
      d.daemon.store
        .events()
        .filter(
          (e): e is EventOf<"inbox.delivered"> => e.type === "inbox.delivered",
        )
        .flatMap((e) => e.data.items),
      [said!.id, goal!.id, late.id],
    );

    writeFileSync(
      file,
      [
        // The owner types while the lead is idle: the turn starts with it. Sent
        // 4 s before Claude Code wrote it.
        user(
          "o1",
          "2026-12-01T10:00:04.000Z",
          "Where does the release stand?",
          { kind: "human" },
          {
            promptSource: "queued",
            sentAtMs: Date.parse("2026-12-01T10:00:00.000Z"),
          },
        ),
        reply("r1", "2026-12-01T10:00:06.000Z", [
          { type: "thinking", thinking: "..." },
        ]),
        reply("r2", "2026-12-01T10:00:07.000Z", [
          { type: "tool_use", id: "t1", name: "status", input: {} },
        ]),
        user("t1r", "2026-12-01T10:00:08.000Z", [
          { type: "tool_result", tool_use_id: "t1", content: "ok" },
        ]),
        // Mid-turn, the owner types again and the mod submits the owner's words
        // from the UI: both taken into the running turn.
        queued("o2", "2026-12-01T10:00:09.000Z", "Also: no new features.", {
          kind: "human",
        }),
        queued(
          "p1",
          "2026-12-01T10:00:09.500Z",
          "Hold the queue until the release.",
          { ...MOD, asUser: true },
        ),
        // Claude Code's own stand-in answer is no response from the model.
        entry({
          type: "assistant",
          uuid: "syn",
          timestamp: "2026-12-01T10:00:10.000Z",
          message: {
            role: "assistant",
            model: "<synthetic>",
            content: [{ type: "text", text: "No response requested." }],
          },
        }),
        reply("r3", "2026-12-01T10:00:12.000Z", [
          {
            type: "text",
            text: "The release is green; holding the queue, and no new features.",
          },
        ]),
        // A goal starts the next turn, and the lead answers it.
        user(
          "p2",
          "2026-12-01T10:01:00.000Z",
          "The program-mod plugin sent a message:\nMessage from owner:\n\nYour goal is now: ship 1.0\n\nThis is how Claude Code surfaces a prompt a plugin submits between turns.",
          MOD,
          {
            pluginPrompt: {
              name: "program-mod",
              text: "Message from owner:\n\nYour goal is now: ship 1.0",
            },
          },
        ),
        reply("r4", "2026-12-01T10:01:03.000Z", [
          { type: "text", text: "Goal taken: ship 1.0." },
        ]),
        // The next goal enters a turn that ends before the model is asked again.
        queued(
          "p3",
          "2026-12-01T10:02:00.000Z",
          "Message from owner:\n\nYour goal is now: ship 1.1",
          MOD,
        ),
      ].join(""),
    );
    await d.keepTranscripts();

    const sent = () =>
      d.daemon.store
        .events()
        .filter(
          (e): e is EventOf<"message.sent"> =>
            e.type === "message.sent" && !!e.data.inSession,
        );
    // Both sides, in the order the session has them, each at the time it was
    // sent by the session's clock.
    assert.deepEqual(
      sent().map((e) => [
        e.actor === "owner" ? "owner" : e.actor === lead.id ? "lead" : e.actor,
        e.data.to,
        e.data.text,
        e.data.inSession!.uuid,
        e.data.sentAt,
      ]),
      [
        [
          "owner",
          ["lead"],
          "Where does the release stand?",
          "o1",
          "2026-12-01T10:00:00.000Z",
        ],
        [
          "owner",
          ["lead"],
          "Also: no new features.",
          "o2",
          "2026-12-01T10:00:09.000Z",
        ],
        [
          "lead",
          ["owner"],
          "The release is green; holding the queue, and no new features.",
          "r3",
          "2026-12-01T10:00:12.000Z",
        ],
        [
          "lead",
          ["owner"],
          "Goal taken: ship 1.0.",
          "r4",
          "2026-12-01T10:01:03.000Z",
        ],
      ],
    );
    const typedAt = sent()[0]!;
    assert.notEqual(
      typedAt.ts,
      typedAt.data.sentAt,
      "`ts` is when the platform read it",
    );
    assert.ok(
      sent()
        .filter((e) => e.actor === "owner")
        .every((e) => e.source?.channel === "session"),
    );
    // The UI's chat has the conversation whole, in the order it was had.
    const chat = d.daemon.state.messages.filter(
      (m) =>
        (m.from === "owner" && m.to.includes("lead")) ||
        (m.from === "lead" && m.to.includes("owner")),
    );
    assert.deepEqual(
      chat.map((m) => m.text),
      [
        "Where does the release stand?",
        "Also: no new features.",
        "The release is green; holding the queue, and no new features.",
        "Goal taken: ship 1.0.",
        "Hold the queue until the release.",
      ],
    );
    assert.ok(
      chat.slice(0, 4).every((m, i, all) => i === 0 || all[i - 1]!.ts <= m.ts),
    );

    // What the model was given, and when it first responded with it.
    const seen = () =>
      d.daemon.store
        .events()
        .filter((e): e is EventOf<"inbox.seen"> => e.type === "inbox.seen")
        .map((e): [string, string[], string] => [
          e.data.to,
          e.data.items,
          e.data.inSession.uuid,
        ]);
    const [o1, o2] = sent().map((e) => e.data.id);
    assert.deepEqual(seen(), [
      [lead.id, [o1], "r1"],
      [lead.id, [o2, said!.id], "r3"],
      [lead.id, [goal!.id], "r4"],
    ]);
    // The last goal was delivered and never seen: delivered, with no `inbox.seen`.
    assert.ok(!seen().some((s) => s[1].includes(late.id)));
    // The lead acted when its model last wrote, by the session's clock, though the platform read it later.
    assert.equal(
      d.daemon.state.agents[lead.id]!.lastActed! >= "2026-12-01T10:01:03.000Z",
      true,
    );

    // A response read in a later pass still settles what waits on it.
    appendFileSync(
      file,
      reply("r5", "2026-12-01T10:02:05.000Z", [
        { type: "text", text: "On 1.1." },
      ]),
    );
    await d.keepTranscripts();
    assert.deepEqual(seen().at(-1), [lead.id, [late.id], "r5"]);

    // The mod acknowledges an item once `prompt.submit` resolves, which can
    // come after the model has answered it: the response read first waits
    // for the delivery, which settles it.
    d.daemon.say("One more thing.");
    const slow = items().find(
      (i) => i.kind === "message" && i.text === "One more thing.",
    )!;
    appendFileSync(
      file,
      queued("p4", "2026-12-01T10:03:00.000Z", "One more thing.", {
        ...MOD,
        asUser: true,
      }) +
        reply("r6", "2026-12-01T10:03:02.000Z", [
          { type: "text", text: "Noted." },
        ]),
    );
    await d.keepTranscripts();
    assert.deepEqual(
      seen().at(-1),
      [lead.id, [late.id], "r5"],
      "nothing to match yet",
    );
    d.daemon.ack(lead.id, [slow.id]);
    const tail = d.daemon.store
      .events()
      .slice(-2)
      .map((e) => e.type);
    assert.deepEqual(tail, ["inbox.delivered", "inbox.seen"]);
    assert.deepEqual(seen().at(-1), [lead.id, [slow.id], "r6"]);

    // A daemon on this reading, opening a ledger an earlier one wrote, reads
    // every kept transcript again from its start, and records nothing twice.
    const count = d.daemon.store.events().length;
    await d.daemon.stopAll("restart");
    await d.close();
    const ledger = join(root, "transcripts", ".ledger.json");
    const old = record(JSON.parse(readFileSync(ledger, "utf8")), "the ledger");
    delete old.version;
    delete old.pending;
    writeFileSync(ledger, JSON.stringify(old));
    open = await startDaemon({
      root,
      scripts: () => idle,
      transcripts: projects,
    });
    await open.keepTranscripts();
    const after = open.daemon.store
      .events()
      .slice(count)
      .filter(
        (e) =>
          (e.type === "message.sent" && e.data.inSession !== undefined) ||
          e.type === "inbox.seen",
      );
    assert.deepEqual(after, []);
    assert.equal(at(JSON.parse(readFileSync(ledger, "utf8")), "version"), 2);
  } finally {
    await open.daemon.stopAll("test finished");
    await open.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(projects, { recursive: true, force: true });
  }
});

void test("a transcript read before this reading gains what it missed: the lead's side, and the owner's words taken in mid-turn", async () => {
  const projects = mkdtempSync(join(tmpdir(), "ap-record-projects-"));
  const { root, d } = await program({ transcripts: projects });
  let open = d;
  try {
    const lead = programLead(d.daemon.state)!;
    const sessionId = lead.sessionId!;
    // The earlier reading found only the owner's words that started a turn.
    d.daemon.typedInSession(lead.id, "First.", {
      sessionId,
      uuid: "o1",
      ts: "2026-12-01T10:00:00.000Z",
    });
    await d.daemon.stopAll("restart");
    await d.close();
    const own = join(
      projects,
      projectFolder(realpathSync(join(root, "agents", "lead", "program"))),
    );
    mkdirSync(own, { recursive: true });
    const text = [
      user("o1", "2026-12-01T10:00:00.000Z", "First.", { kind: "human" }),
      reply("r1", "2026-12-01T10:00:02.000Z", [{ type: "text", text: "One." }]),
      queued("o2", "2026-12-01T10:00:03.000Z", "Second, mid-turn.", {
        kind: "human",
      }),
      reply("r2", "2026-12-01T10:00:05.000Z", [{ type: "text", text: "Two." }]),
    ].join("");
    writeFileSync(join(own, `${sessionId}.jsonl`), text);
    // Its ledger had read all of it, and has no version.
    writeFileSync(
      join(root, "transcripts", ".ledger.json"),
      JSON.stringify({
        mode: "link",
        read: { [`lead/${sessionId}.jsonl`]: Buffer.byteLength(text) },
      }),
    );

    open = await startDaemon({
      root,
      scripts: () => idle,
      transcripts: projects,
    });
    await open.keepTranscripts();
    const sent = open.daemon.store
      .events()
      .filter(
        (e): e is EventOf<"message.sent"> =>
          e.type === "message.sent" && !!e.data.inSession,
      );
    assert.deepEqual(
      sent.map((e) => [e.data.inSession!.uuid, e.data.text]),
      [
        ["o1", "First."],
        ["r1", "One."],
        ["o2", "Second, mid-turn."],
        ["r2", "Two."],
      ],
    );
  } finally {
    await open.daemon.stopAll("test finished");
    await open.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(projects, { recursive: true, force: true });
  }
});

void test("where links can't be made, transcripts are copied as they grow, and a replaced one is set aside", async () => {
  const root = mkdtempSync(join(tmpdir(), "ap-record-copy-"));
  const projects = mkdtempSync(join(tmpdir(), "ap-record-projects-"));
  try {
    const agent: Agent = {
      id: "ag_w1",
      name: "w1",
      role: "worker",
      project: null,
      supervisor: "owner",
      depth: 1,
      backend: "local",
      sessionId: null,
      url: null,
      model: "opus",
      brief: "Do the work.",
      goal: null,
      state: "idle",
      budget: 1,
      spent: 0,
      delegated: 0,
      createdAt: "2026-12-01T10:00:00.000Z",
    };
    mkdirSync(join(root, "agents", "w1", "program"), { recursive: true });
    const own = join(
      projects,
      projectFolder(realpathSync(join(root, "agents", "w1", "program"))),
    );
    mkdirSync(own, { recursive: true });
    const typed: TranscriptRef[] = [];
    const kept: string[] = [];
    const keeper = new Transcripts(
      root,
      {
        kept: (_a, _s, path) => kept.push(path),
        typed: (_a, _t, at) => typed.push(at),
      },
      { projects, links: false },
    );
    const src = join(own, "ss.jsonl");
    const one = user("c1", "2026-12-01T10:00:00.000Z", "first", {
      kind: "human",
    });
    const two = user("c2", "2026-12-01T10:01:00.000Z", "second", {
      kind: "human",
    });
    writeFileSync(src, one + two.slice(0, 10));
    await keeper.keep([agent]);
    const dst = join(keptTranscripts(root, "w1"), "ss.jsonl");
    assert.notEqual(statSync(dst).ino, statSync(src).ino, "a copy");
    assert.equal(
      readFileSync(dst, "utf8"),
      one,
      "up to the last complete line",
    );
    appendFileSync(src, two.slice(10));
    await keeper.keep([agent]);
    assert.equal(readFileSync(dst, "utf8"), one + two);
    assert.deepEqual(
      typed.map((t) => t.uuid),
      ["c1", "c2"],
    );
    // A shorter file under the same name was rewritten: what was kept is set aside, not lost.
    const tmp = join(own, "new");
    writeFileSync(tmp, two);
    renameSync(tmp, src);
    await keeper.keep([agent]);
    assert.equal(readFileSync(dst, "utf8"), two);
    const aside = readdirSync(keptTranscripts(root, "w1")).filter((f) =>
      f.startsWith("ss.jsonl."),
    );
    assert.equal(aside.length, 1);
    assert.equal(
      readFileSync(join(keptTranscripts(root, "w1"), aside[0]!), "utf8"),
      one + two,
    );
    assert.ok(kept.every((p) => p === "transcripts/w1/ss.jsonl"));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(projects, { recursive: true, force: true });
  }
});
