import { randomBytes, timingSafeEqual } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { serve, type ServerType } from "@hono/node-server";
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { serveStatic } from "@hono/node-server/serve-static";
import { Refusal, programServer, replacedSession } from "@ap/mcp";
import {
  LIVE,
  agentByName,
  type AgentId,
  type OwnerAccess,
  type ProgramReader,
  type ProgramEvent,
  type RepoView,
  type Settings,
} from "@ap/shared";
import type { Daemon, LeadArgs } from "./daemon.ts";
import type { Workspace } from "./workspace.ts";
import { gitHttp } from "./githttp.ts";
import { isRecord } from "./json.ts";
import { BOOKKEEPING, ownerChannel } from "./store.ts";
import { repoFile, repoNames, repoView, transcript } from "./views.ts";

const UI_DIST = new URL("../../ui/dist/", import.meta.url).pathname;

/** The built UI's entry: renders a page for a request, from what the daemon knows. */
type Render = (
  request: Request,
  locals: { program: ProgramReader; access: OwnerAccess },
) => Promise<Response>;

/**
 * A copy of the UI as built when this process started. The daemon serves the
 * code it started with, so a rebuild in the working tree mustn't reach a
 * running program's pages. It lives in `under`, the program's folder for a
 * daemon: a shared temporary folder is writable by code agents run, and the UI
 * holds the owner's token.
 */
function uiSnapshot(under: string): string {
  const dir = mkdtempSync(join(under, "ui-"));
  if (existsSync(UI_DIST)) cpSync(UI_DIST, dir, { recursive: true });
  return dir;
}

/** The token a request carries as a bearer; '' where it carries none. */
function bearer(c: {
  req: { header(name: string): string | undefined };
}): string {
  return (c.req.header("authorization") ?? "").replace(/^Bearer\s+/i, "");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A request's JSON body, to read with the checks below; {} where it has none. */
async function body(c: Context): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await c.req.json();
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

type Kind = "string" | "number" | "boolean";
type KindOf<K extends Kind> = K extends "string"
  ? string
  : K extends "number"
    ? number
    : boolean;

/** A field of the owner's request, if given: refused when it isn't of its kind. */
function given<K extends Kind>(
  b: Record<string, unknown>,
  key: string,
  kind: K,
): KindOf<K> | undefined {
  const v = b[key];
  if (v === undefined) return undefined;
  if (!isKind(v, kind)) throw new Refusal(`${key} must be a ${kind}.`);
  return v;
}

function isKind<K extends Kind>(v: unknown, kind: K): v is KindOf<K> {
  return typeof v === kind;
}

/** A field the owner's request must give. */
function needed<K extends Kind>(
  b: Record<string, unknown>,
  key: string,
  kind: K,
): KindOf<K> {
  const v = given(b, key, kind);
  if (v === undefined) throw new Refusal(`Give ${key}.`);
  return v;
}

/** A list of names the owner's request must give. */
function names(b: Record<string, unknown>, key: string): string[] {
  const v = b[key];
  if (!Array.isArray(v)) throw new Refusal(`${key} must be a list of names.`);
  return v.map((n) => {
    if (typeof n !== "string" || n.trim() === "")
      throw new Refusal(`${key} must be a list of names.`);
    return n.trim();
  });
}

/** The settings the owner's request changes. */
function settingsPatch(b: Record<string, unknown>): Partial<Settings> {
  const patch: Partial<Settings> = {};
  const name = given(b, "name", "string");
  if (name !== undefined) patch.name = name;
  const budget = given(b, "budget", "number");
  if (budget !== undefined) patch.budget = budget;
  const maxDepth = given(b, "maxDepth", "number");
  if (maxDepth !== undefined) patch.maxDepth = maxDepth;
  const maxLocal = given(b, "maxLocal", "number");
  if (maxLocal !== undefined) patch.maxLocal = maxLocal;
  const maxCloud = given(b, "maxCloud", "number");
  if (maxCloud !== undefined) patch.maxCloud = maxCloud;
  const defaultModel = given(b, "defaultModel", "string");
  if (defaultModel !== undefined) patch.defaultModel = defaultModel;
  const leadStartsProjects = given(b, "leadStartsProjects", "boolean");
  if (leadStartsProjects !== undefined)
    patch.leadStartsProjects = leadStartsProjects;
  if (b.colleagues !== undefined) {
    if (!Array.isArray(b.colleagues))
      throw new Refusal("colleagues must be a list of { name, about }.");
    patch.colleagues = b.colleagues.map((c: unknown) => {
      if (!isRecord(c)) throw new Refusal("Each colleague is { name, about }.");
      return {
        name: needed(c, "name", "string").trim(),
        about: needed(c, "about", "string").trim(),
      };
    });
  }
  return patch;
}

/** A new program's settings, as the owner's request gives them. */
function settingsOf(value: unknown): Settings {
  const b = isRecord(value) ? value : {};
  const patch = settingsPatch(b);
  return {
    name: needed(b, "name", "string"),
    budget: needed(b, "budget", "number"),
    maxDepth: needed(b, "maxDepth", "number"),
    maxLocal: needed(b, "maxLocal", "number"),
    maxCloud: needed(b, "maxCloud", "number"),
    defaultModel: needed(b, "defaultModel", "string"),
    ...(patch.leadStartsProjects === undefined
      ? {}
      : { leadStartsProjects: patch.leadStartsProjects }),
  };
}

/** The program lead the owner's request starts. */
function leadOf(b: Record<string, unknown>): LeadArgs {
  const model = given(b, "model", "string");
  return {
    name: needed(b, "name", "string"),
    brief: needed(b, "brief", "string"),
    goal: needed(b, "goal", "string"),
    ...(model === undefined ? {} : { model }),
  };
}

/** Runs an owner operation, turning a refusal into a 409 the caller can read. */
async function op(c: Context, fn: () => unknown): Promise<Response> {
  try {
    const result = await fn();
    return c.json(result ?? { ok: true });
  } catch (err) {
    if (err instanceof Refusal) return c.json({ error: err.message }, 409);
    throw err;
  }
}

/**
 * The agents' port: the `program` MCP server, one stateless request at a time,
 * and the program's repositories over git's HTTP protocol. A local agent is
 * identified by its token; a cloud agent by its session's id, which its
 * repository's `.mcp.json` and its git config send as `X-Agent-Session`. The
 * relay forwards cloud agents' requests here unchanged.
 */
export function agentApp(
  daemon: Daemon,
  ws: Workspace,
  ownerUrl: () => string | null = () => null,
): Hono {
  const app = new Hono();
  // An agent's every session gets a token of its own; a cloud session is
  // always its agent's current one.
  const session = (
    c: Context,
  ): { agent: AgentId; current: boolean } | undefined => {
    const token = bearer(c);
    if (token) return daemon.store.agentForToken(token);
    const remote = c.req.header("x-agent-session");
    const agent =
      remote !== undefined && remote !== ""
        ? daemon.agentForCloudSession(remote)
        : undefined;
    return agent !== undefined ? { agent, current: true } : undefined;
  };
  const caller = (c: Context): AgentId | undefined => {
    const s = session(c);
    return s?.current === true ? s.agent : undefined;
  };
  app.all("/mcp", async (c) => {
    const s = session(c);
    if (!s) return c.json({ error: "unknown agent" }, 401);
    // A replaced session's calls say nothing about whether the agent's current
    // one is alive.
    if (s.current) daemon.touch(s.agent);
    // Stateless: without a session id generator, each request stands alone.
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
    });
    await programServer(s.current ? daemon : replacedSession(daemon), s.agent, {
      ownerUrl,
    }).connect(transport);
    return transport.handleRequest(c.req.raw);
  });
  // What a cloud session's setup script needs before it can do anything else:
  // who it is, and which repositories to clone. Plain text, for a shell to
  // read.
  app.get("/agent", (c) => {
    const agent = caller(c);
    if (agent === undefined) return c.text("unknown agent\n", 401);
    const a = daemon.state.agents[agent]!;
    return c.text(`${a.name}\n${ws.deliverables().join(" ")}\n`);
  });
  app.all("/git/*", async (c) => {
    const agent = caller(c);
    // Git asks again with credentials only after a 401 that names a scheme;
    // ours never will.
    if (agent === undefined) return c.text("unknown agent\n", 403);
    const a = daemon.state.agents[agent]!;
    if (!LIVE.has(a.state)) return c.text(`${a.name} is ${a.state}\n`, 403);
    return gitHttp(
      c.req.raw,
      ws.repos,
      c.req.path.slice("/git".length),
      a.name,
      (bytes) => {
        // What the repositories' traffic comes to, which nothing else here
        // can say and which decides what a home elsewhere would cost.
        appendFile(
          join(ws.repos, ".requests.log"),
          `${new Date().toISOString()}\t${a.name}\t${c.req.method}\t${c.req.path}${new URL(c.req.url).search}\t${bytes}\n`,
        ).catch((err: unknown) =>
          console.error("recording a git request failed", err),
        );
      },
    );
  });
  return app;
}

/**
 * The owner's port: the UI, and the only way to approve a project, change the
 * program's settings, or steer the program lead. Its token lives only in the
 * daemon's memory; a browser gets it through a one-time login link.
 */
export function ownerApp(
  daemon: Daemon,
  root: string,
  token: string,
): { app: Hono; loginCode: () => string; close: () => void } {
  const app = new Hono();
  const store = daemon.store;
  const ui = uiSnapshot(root);
  const codes = new Set<string>();

  // The token goes to the page through the address's fragment, which never
  // reaches a server or a log, as `pnpm ui` sends it. The page keeps it in this
  // origin's storage, and the UI's service worker sends it as a header with
  // every request, page loads included. Not a cookie: a browser sends a cookie
  // to every port on the host, agents' dev servers included, and storage and
  // service workers are per origin.
  app.get("/login/:code", (c) => {
    const code = c.req.param("code");
    if (!codes.delete(code))
      return c.text("This login link has been used or never existed.", 403);
    // Only a path on this origin: a login link is never a redirect elsewhere.
    const asked = c.req.query("next") ?? "/";
    const next =
      asked.startsWith("/") && !asked.startsWith("//") && !asked.includes("\\")
        ? asked
        : "/";
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
    const to = `${next.split("#")[0]}#token=${encodeURIComponent(token)}`;
    return c.html(
      `<!doctype html><meta charset="utf-8"><title>Signing in</title><script>location.replace(${JSON.stringify(to).replace(/</g, "\\u003c")});</script>`,
    );
  });

  app.use("/api/*", async (c, next) => {
    if (!same(bearer(c), token))
      return c.json({ error: "owner token required" }, 401);
    // A change comes only from this origin's own pages.
    const origin = c.req.header("origin");
    if (
      c.req.method !== "GET" &&
      c.req.method !== "HEAD" &&
      origin !== undefined &&
      origin !== "" &&
      origin !== new URL(c.req.url).origin
    ) {
      return c.json({ error: "cross-origin request refused" }, 403);
    }
    // Who the owner's acts come from, for the log: the UI's own pages, in a
    // browser, which marks their requests same-origin in a header no page can
    // set, or a tool holding the owner's token.
    return ownerChannel.run(
      {
        channel:
          c.req.header("sec-fetch-site") === "same-origin" ? "ui" : "api",
      },
      next,
    );
  });

  app.get("/api/state", (c) => c.json(store.state));
  app.get("/api/events", (c) =>
    c.json(store.events(Number(c.req.query("after") ?? 0))),
  );
  app.get("/api/events/stream", (c) =>
    streamSSE(c, async (stream) => {
      let after = Number(
        c.req.query("after") ?? c.req.header("last-event-id") ?? 0,
      );
      const queue: ProgramEvent[] = [];
      let wake: (() => void) | null = null;
      const off = store.subscribe((e) => {
        queue.push(e);
        wake?.();
      });
      stream.onAbort(() => {
        off();
        wake?.();
      });
      for (const e of store.events(after)) {
        await stream.writeSSE({ id: String(e.seq), data: JSON.stringify(e) });
        after = e.seq;
      }
      while (!stream.aborted) {
        if (!queue.length)
          await new Promise<void>((r) => {
            wake = r;
            setTimeout(r, 15000);
          });
        wake = null;
        for (const e of queue.splice(0)) {
          if (e.seq > after) {
            await stream.writeSSE({
              id: String(e.seq),
              data: JSON.stringify(e),
            });
            after = e.seq;
          }
        }
        if (!queue.length) await stream.writeSSE({ event: "ping", data: "" });
      }
    }),
  );
  app.get("/api/transcript/:name", (c) => {
    const agent = Object.values(store.state.agents).find(
      (a) => a.name === c.req.param("name"),
    );
    return agent
      ? c.json(transcript(root, agent))
      : c.json({ error: "no such agent" }, 404);
  });
  app.get("/api/repos", (c) => c.json(repoNames(root)));
  app.get("/api/repos/:name/file", (c) => {
    const text = repoFile(root, c.req.param("name"), c.req.query("path") ?? "");
    return text === null
      ? c.json({ error: "no such file" }, 404)
      : c.text(text);
  });
  app.get("/api/repos/:name", (c) => {
    const view = repoView(root, c.req.param("name"));
    return view ? c.json(view) : c.json({ error: "no such repository" }, 404);
  });

  app.post("/api/program", async (c) =>
    op(c, async () =>
      daemon.createProgram(settingsOf((await body(c)).settings)),
    ),
  );
  app.patch("/api/settings", async (c) =>
    op(c, async () => daemon.changeSettings(settingsPatch(await body(c)))),
  );
  app.post("/api/lead", async (c) =>
    op(c, async () => daemon.startLead(leadOf(await body(c)))),
  );
  // `via` names a tool sending on the owner's behalf, so the record tells it
  // from what the owner wrote.
  app.post("/api/lead/say", async (c) =>
    op(c, async () => {
      const b = await body(c);
      return {
        ok: true,
        id: daemon.say(
          needed(b, "text", "string"),
          typeof b.via === "string" && b.via.trim() !== ""
            ? b.via.trim().slice(0, 40)
            : undefined,
        ),
      };
    }),
  );
  // From one of the program's colleagues, to any of its agents.
  app.post("/api/messages", async (c) =>
    op(c, async () => {
      const b = await body(c);
      return {
        ok: true,
        id: daemon.sayAs(
          needed(b, "from", "string"),
          names(b, "to"),
          needed(b, "text", "string"),
        ),
      };
    }),
  );
  app.post("/api/lead/goal", async (c) =>
    op(c, async () =>
      daemon.steer(needed(await body(c), "condition", "string")),
    ),
  );
  app.post("/api/agents/:name/supervisor", async (c) =>
    op(c, async () => {
      const body = await c.req.json<{ to?: unknown }>();
      if (typeof body.to !== "string") throw new Refusal("Give to.");
      return { text: daemon.ownerReassign(c.req.param("name"), body.to) };
    }),
  );
  app.post("/api/lead/resume", async (c) =>
    op(c, async () => ({ text: await daemon.resumeLead() })),
  );
  app.post("/api/lead/renew", async (c) =>
    op(c, async () => ({ text: await daemon.renewLead() })),
  );
  app.post("/api/projects/:name/approve", async (c) =>
    op(c, async () =>
      daemon.approveProject(
        c.req.param("name"),
        given(await body(c), "budget", "number"),
      ),
    ),
  );
  app.post("/api/stop", async (c) =>
    op(c, async () => daemon.stopAll("stopped by the owner")),
  );

  // The pages: rendered by the UI's server, in this process, from the store.
  // Its scripts, styles, fonts and service worker are static, and hold nothing
  // of the program's.
  const source = ownerSource(daemon, root);
  let renderer: Promise<Render | null> | null = null;
  const load = () =>
    (renderer ??= import(pathToFileURL(join(ui, "server", "entry.mjs")).href)
      .then((m: { render: Render }) => m.render)
      .catch(() => null));
  app.use(
    "/*",
    serveStatic({ root: join(ui, "client"), rewriteRequestPath: (p) => p }),
  );
  app.all("*", async (c) => {
    const render = await load();
    if (!render)
      return c.text(
        "The owner UI is not built. Run pnpm build, then restart the daemon.",
        503,
      );
    if (
      c.req.method !== "GET" &&
      c.req.method !== "HEAD" &&
      c.req.header("origin") !== new URL(c.req.url).origin
    ) {
      return c.text("cross-origin request refused", 403);
    }
    const sent = bearer(c);
    const access: OwnerAccess = !sent
      ? "signed-out"
      : same(sent, token)
        ? "owner"
        : "refused";
    const res = await render(c.req.raw, { program: source.read, access });
    const headers = new Headers(res.headers);
    headers.set("Cache-Control", "no-store");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("Vary", "Authorization");
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  });

  return {
    app,
    loginCode: () => {
      const code = randomBytes(16).toString("base64url");
      codes.add(code);
      return code;
    },
    close: () => {
      source.close();
      rmSync(ui, { recursive: true, force: true });
    },
  };
}

/**
 * The program as the owner's pages read it: the store, the transcripts on this
 * machine, and the repositories. The log is held in memory, read from the
 * store once and followed after, since every page reads all of it, without
 * the platform's bookkeeping, which no page shows and is most of it. A
 * repository is read again only when a push has changed it, since every live
 * refresh of a page reads it.
 */
function ownerSource(
  daemon: Daemon,
  root: string,
): { read: ProgramReader; close: () => void } {
  const store = daemon.store;
  const log = [...store.except(BOOKKEEPING)];
  const changed = new Map<string, number>();
  for (const e of log)
    if (e.type === "repo.updated") changed.set(e.data.repo, e.seq);
  const off = store.subscribe((e) => {
    if (BOOKKEEPING.includes(e.type)) return;
    log.push(e);
    if (e.type === "repo.updated") changed.set(e.data.repo, e.seq);
  });
  const views = new Map<string, { seq: number; view: RepoView | null }>();
  const files = new Map<string, { seq: number; text: string | null }>();
  let names: { at: number; list: string[] } | null = null;
  const read: ProgramReader = {
    get state() {
      return store.state;
    },
    // All of it is the array itself, which pages only read.
    events: (after = 0) => (after ? log.filter((e) => e.seq > after) : log),
    subscribe: (l) => store.subscribe(l),
    transcript: async (name) => {
      const agent = agentByName(store.state, name);
      const entries = agent ? transcript(root, agent) : [];
      return entries.length ? entries : null;
    },
    repos: async () => {
      if (!names || Date.now() - names.at > 10_000)
        names = { at: Date.now(), list: repoNames(root) };
      return names.list;
    },
    repo: async (name) => {
      const seq = changed.get(name) ?? 0;
      const known = views.get(name);
      if (known?.seq === seq) return known.view;
      const view = repoView(root, name);
      views.set(name, { seq, view });
      return view;
    },
    file: async (repo, path) => {
      const seq = changed.get(repo) ?? 0;
      const key = `${repo}:${path}`;
      const known = files.get(key);
      if (known?.seq === seq) return known.text;
      const text = repoFile(root, repo, path);
      files.set(key, { seq, text });
      return text;
    },
    // The same operations the owner API runs; a refusal rejects with its reason.
    act: {
      approve: async (project, budget) => {
        daemon.approveProject(project, budget);
      },
      startLead: async (lead) => {
        await daemon.startLead(lead);
      },
      say: async (text) => {
        daemon.say(text);
      },
      steer: async (condition) => {
        daemon.steer(condition);
      },
      changeSettings: async (patch) => {
        daemon.changeSettings(patch);
      },
      stopAll: () => daemon.stopAll("stopped by the owner"),
    },
  };
  return { read, close: off };
}

export function listen(
  app: Hono,
  port: number,
  hostname = "127.0.0.1",
): Promise<ServerType & { port: number }> {
  return new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port, hostname }, (info) =>
      resolve(Object.assign(server, { port: info.port })),
    );
  });
}
