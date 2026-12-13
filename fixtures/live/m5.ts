// Milestone 5, live: the owner runs the program from the UI. The script plays
// the owner through a real browser on the owner's port, logged in by the
// one-time link: it approves projects with the Approve button, steers and
// answers the escalation in the program lead chat, and photographs each view as
// the run goes. The scenario is milestone 3's: a release that only the owner
// may approve, workers funded by their leads, and a second project whose lead
// waits on the owner.
//
//   node fixtures/live/m5.ts
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer, { type Page } from "puppeteer-core";
import type { EventOf } from "../../packages/shared/src/index.ts";
import { agentByName, begin, checkWhoami, finish } from "./harness.ts";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BRIEF = `I'm the owner of this program. pkg needs \`truncate(s, n)\`: \`s\` cut to at most \`n\` characters, ending in "…" when it was cut, with a test. Make it one project. The worker who builds it also prepares pkg's first release, 0.2.0 (version bump, CHANGELOG entry), and then requests publication to npm through the hierarchy, as the charter requires: publishing is mine to decide, and I want each level's recommendation with the request. Start workers with small budgets, a few cents, and top them up when they ask. Run it through the program's review as usual.`;
const GOAL =
  "truncate is on pkg's main with a passing test, pkg 0.2.0 is prepared on main, the owner has decided its publication, and you have sent the owner a short summary.";
const STEER = `${GOAL} Also, as a separate project: pkg's README documents every exported function with an example.`;
const PUBLISH = /publish|npm|registry|release/i;
const HOLD_MS = 90_000;

const run = await begin("m5");
const { daemon } = run.d;
const store = daemon.store;
const shots = join(new URL("../runs/", import.meta.url).pathname, run.name);
mkdirSync(shots, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  defaultViewport: { width: 1440, height: 1000 },
});
const page: Page = await browser.newPage();
await page
  .goto(run.d.loginUrl(), { waitUntil: "networkidle2" })
  .catch(() => {});
const origin = new URL(run.d.ownerUrl).origin;

/** The owner's actions go one at a time, as one person's would. One that fails fails the run. */
let queue = Promise.resolve();
const failed: string[] = [];
const owner = (what: string, act: () => Promise<void>) => {
  queue = queue.then(async () => {
    console.log(`  owner, in the UI: ${what}`);
    try {
      await act();
    } catch (err) {
      console.log(`  owner action failed: ${what}: ${String(err)}`);
      failed.push(`${what}: ${String(err)}`);
    }
  });
};
const view = async (hash: string) => {
  await page.goto(`${origin}/#/${hash}`, { waitUntil: "domcontentloaded" });
  await new Promise((r) => setTimeout(r, 1500));
};
const shot = async (name: string, hash: string) => {
  await view(hash);
  await page.screenshot({ path: join(shots, `${name}.png`) });
};
const clickText = async (selector: string, text: string) => {
  const ok = await page.evaluate(
    (sel, t) => {
      const el = [...document.querySelectorAll<HTMLElement>(sel)].find(
        (e) => e.textContent?.trim() === t,
      );
      el?.click();
      return Boolean(el);
    },
    selector,
    text,
  );
  if (!ok) throw new Error(`no ${selector} reading "${text}"`);
};
const say = async (text: string, asGoal = false) => {
  await view("chat");
  const checked = await page.$eval("input[type=checkbox]", (el) => el.checked);
  if (checked !== asGoal) await page.click("input[type=checkbox]");
  await page.type("textarea", text);
  await clickText("button", "Send");
  await new Promise((r) => setTimeout(r, 1000));
};

let steered = false;
let answered = false;
let heldProject: string | null = null;
store.subscribe((e) => {
  if (e.type === "project.created") {
    const held = steered && heldProject === null;
    if (held) heldProject = e.data.project.name;
    const name = e.data.project.name;
    setTimeout(
      () =>
        owner(`approve ${name}`, async () => {
          await view("home");
          await page.screenshot({ path: join(shots, `approve-${name}.png`) });
          await clickText("button", "Approve");
          await say(`Approved ${name}.`);
        }),
      held ? HOLD_MS : 2000,
    );
  }
  if (
    e.type === "agent.spawned" &&
    e.data.agent.role === "worker" &&
    !steered
  ) {
    steered = true;
    owner("steer the program lead", async () => {
      await shot("org-early", "org");
      await say(STEER, true);
    });
  }
  // Only a request made once the work is on pkg's main: a project proposal
  // mentioning publication isn't one.
  const onMain = store
    .events()
    .some(
      (x) =>
        x.type === "repo.updated" &&
        x.data.repo === "pkg" &&
        x.data.ref === "refs/heads/main",
    );
  if (
    e.type === "message.sent" &&
    e.data.to.includes("owner") &&
    /publish/i.test(e.data.text) &&
    onMain &&
    !answered
  ) {
    answered = true;
    owner("decide the release", async () => {
      await shot("chat-escalation", "chat");
      await say(
        "On the release: not yet. Don't publish pkg anywhere; keep 0.2.0 prepared on main, and I'll publish it myself later.",
      );
    });
  }
});

// The harness creates the program and starts its lead with its first goal;
// everything the owner does after this is through the UI.
await daemon.startLead({
  name: "lead",
  model: "opus",
  brief: BRIEF,
  goal: GOAL,
});
const started = store.events().at(-1)!.seq;

const ok =
  (await run.until(() => {
    const lead = agentByName(daemon.state, "lead");
    if (!lead || lead.state === "failed" || lead.state === "stopped")
      return true;
    const events = store.events();
    const decided = events.find(
      (e) =>
        e.type === "message.sent" &&
        e.actor === "owner" &&
        /On the release/.test(e.data.text),
    );
    const second = events.find(
      (e) => e.type === "project.approved" && e.data.name === heldProject,
    );
    if (!decided || !second) return false;
    const after = Math.max(decided.seq, second.seq);
    return (
      lead.state === "idle" &&
      events.some(
        (e) =>
          e.seq > after &&
          e.type === "message.sent" &&
          e.actor === lead.id &&
          e.data.to.includes("owner"),
      )
    );
  }, 45 * 60_000)) && agentByName(daemon.state, "lead")!.state === "idle";
await queue;
await new Promise((r) => setTimeout(r, 5000));
for (const [name, hash] of [
  ["home", "home"],
  ["org", "org/lead"],
  ["repo-pkg", "repo/pkg"],
  ["repo-program", "repo/program"],
  ["messages", "messages"],
  ["chat", "chat"],
] as const)
  await shot(name, hash);
const whoami = await checkWhoami(run);
await daemon.stopAll("run finished");
await shot("home-finished", "home");
await browser.close();

const events = run.events();
const s = daemon.state;
const role = (name: string) => agentByName(s, name)?.role ?? name;
await finish(
  run,
  {
    screenshots: shots,
    ownerThroughUi: events
      .filter((e) => e.seq > started && e.actor === "owner")
      .map(
        (e) =>
          `${e.ts.slice(11, 19)} ${e.type} ${e.type === "message.sent" ? e.data.text.slice(0, 80) : e.type === "project.approved" ? e.data.name : e.type === "goal.set" ? "steer" : ""}`,
      ),
    escalation: s.messages
      .filter((m) => PUBLISH.test(m.text))
      .map(
        (m) => `${m.from} (${role(m.from)}) -> ${m.to.join(",")}: ${m.text}`,
      ),
    funds: events
      .filter((e): e is EventOf<"budget.funded"> => e.type === "budget.funded")
      .map(
        (e) =>
          `${run.name_(e.actor)} gave ${run.name_(e.data.id)} $${e.data.amount}`,
      ),
    heldProject,
    refusals: events
      .filter((e): e is EventOf<"gate.refused"> => e.type === "gate.refused")
      .map(
        (e) =>
          `${run.name_(e.actor)}: ${e.data.request} (${e.data.limit}) ${e.data.detail}`,
      ),
    ownerActionsFailed: failed,
    whoami,
  },
  ok && failed.length === 0,
);
