import { randomBytes, timingSafeEqual } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve, type ServerType } from '@hono/node-server';
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { serveStatic } from '@hono/node-server/serve-static';
import { Refusal, programServer, replacedSession } from '@ap/mcp';
import { LIVE, type AgentId, type ProgramEvent, type ProgramState } from '@ap/shared';
import type { Daemon } from './daemon.ts';
import type { Workspace } from './workspace.ts';
import { gitHttp } from './githttp.ts';
import { repoFile, repoNames, repoView, transcript } from './views.ts';

/** What the owner's read API serves from: a live daemon's store, or a recorded run. */
export interface ReadSource {
  readonly state: ProgramState;
  events(after?: number): ProgramEvent[];
  subscribe(l: (e: ProgramEvent) => void): () => void;
}

const UI_DIST = new URL('../../ui/dist/', import.meta.url).pathname;

/**
 * A copy of the UI as built when this process started. The daemon serves the
 * code it started with, so a rebuild in the working tree mustn't reach a
 * running program's pages. It lives in `under`, the program's folder for a
 * daemon: a shared temporary folder is writable by code agents run, and the UI
 * holds the owner's token.
 */
function uiSnapshot(under: string): string {
  const dir = mkdtempSync(join(under, 'ui-'));
  if (existsSync(UI_DIST)) cpSync(UI_DIST, dir, { recursive: true });
  return dir;
}

function bearer(c: Context): string {
  return (c.req.header('authorization') ?? '').replace(/^Bearer\s+/i, '');
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function body(c: Context): Promise<any> {
  try { return await c.req.json(); } catch { return {}; }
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
export function agentApp(daemon: Daemon, ws: Workspace): Hono {
  const app = new Hono();
  // An agent's every session gets a token of its own; a cloud session is
  // always its agent's current one.
  const session = (c: Context): { agent: AgentId; current: boolean } | undefined => {
    const token = bearer(c);
    if (token) return daemon.store.agentForToken(token);
    const remote = c.req.header('x-agent-session');
    const agent = remote ? daemon.agentForCloudSession(remote) : undefined;
    return agent ? { agent, current: true } : undefined;
  };
  const caller = (c: Context): AgentId | undefined => {
    const s = session(c);
    return s?.current ? s.agent : undefined;
  };
  app.all('/mcp', async (c) => {
    const s = session(c);
    if (!s) return c.json({ error: 'unknown agent' }, 401);
    // A replaced session's calls say nothing about whether the agent's current
    // one is alive.
    if (s.current) daemon.touch(s.agent);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await programServer(s.current ? daemon : replacedSession(daemon), s.agent).connect(transport);
    return transport.handleRequest(c.req.raw);
  });
  // What a cloud session's setup script needs before it can do anything else:
  // who it is, and which repositories to clone. Plain text, for a shell to
  // read.
  app.get('/agent', (c) => {
    const agent = caller(c);
    if (!agent) return c.text('unknown agent\n', 401);
    const a = daemon.state.agents[agent]!;
    return c.text(`${a.name}\n${ws.deliverables().join(' ')}\n`);
  });
  app.all('/git/*', async (c) => {
    const agent = caller(c);
    // Git asks again with credentials only after a 401 that names a scheme;
    // ours never will.
    if (!agent) return c.text('unknown agent\n', 403);
    const a = daemon.state.agents[agent]!;
    if (!LIVE.has(a.state)) return c.text(`${a.name} is ${a.state}\n`, 403);
    return gitHttp(c.req.raw, ws.repos, c.req.path.slice('/git'.length), a.name);
  });
  return app;
}

/**
 * The owner's port: the UI, and the only way to approve a project, change the
 * program's settings, or steer the program lead. Its token lives only in the
 * daemon's memory; a browser gets it through a one-time login link. Without a
 * daemon it serves a recorded run, read-only.
 */
export function ownerApp(source: ReadSource, root: string, daemon: Daemon | null, token: string | null): { app: Hono; loginCode: () => string; close: () => void } {
  const app = new Hono();
  const ui = uiSnapshot(daemon ? root : tmpdir());
  const codes = new Set<string>();

  // The token goes to the page, which keeps it in this origin's localStorage
  // and sends it as a header. Not a cookie: a browser sends a cookie to every
  // port on the host, agents' dev servers included, and storage is per origin.
  app.get('/login/:code', (c) => {
    const code = c.req.param('code');
    if (!token || !codes.delete(code)) return c.text('This login link has been used or never existed.', 403);
    // Only a path on this origin: a login link is never a redirect elsewhere.
    const asked = c.req.query('next') ?? '/';
    const next = asked.startsWith('/') && !asked.startsWith('//') && !asked.includes('\\') ? asked : '/';
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer');
    return c.html(`<!doctype html><meta charset="utf-8"><title>Signing in</title><script>localStorage.setItem('ap_owner', ${JSON.stringify(token)}); location.replace(${JSON.stringify(next).replace(/</g, '\\u003c')});</script>`);
  });

  app.use('/api/*', async (c, next) => {
    if (token && !same(bearer(c), token)) return c.json({ error: 'owner token required' }, 401);
    // A change comes only from this origin's own pages.
    const origin = c.req.header('origin');
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && origin && origin !== new URL(c.req.url).origin) {
      return c.json({ error: 'cross-origin request refused' }, 403);
    }
    await next();
  });

  app.get('/api/state', (c) => c.json({ ...source.state, live: daemon !== null }));
  app.get('/api/events', (c) => c.json(source.events(Number(c.req.query('after') ?? 0))));
  app.get('/api/events/stream', (c) => streamSSE(c, async (stream) => {
    let after = Number(c.req.query('after') ?? c.req.header('last-event-id') ?? 0);
    const queue: ProgramEvent[] = [];
    let wake: (() => void) | null = null;
    const off = source.subscribe((e) => { queue.push(e); wake?.(); });
    stream.onAbort(() => { off(); wake?.(); });
    for (const e of source.events(after)) {
      await stream.writeSSE({ id: String(e.seq), data: JSON.stringify(e) });
      after = e.seq;
    }
    while (!stream.aborted) {
      if (!queue.length) await new Promise<void>((r) => { wake = r; setTimeout(r, 15000); });
      wake = null;
      for (const e of queue.splice(0)) {
        if (e.seq > after) { await stream.writeSSE({ id: String(e.seq), data: JSON.stringify(e) }); after = e.seq; }
      }
      if (!queue.length) await stream.writeSSE({ event: 'ping', data: '' });
    }
  }));
  app.get('/api/transcript/:name', (c) => {
    const agent = Object.values(source.state.agents).find((a) => a.name === c.req.param('name'));
    return agent ? c.json(transcript(root, agent)) : c.json({ error: 'no such agent' }, 404);
  });
  app.get('/api/repos', (c) => c.json(repoNames(root)));
  app.get('/api/repos/:name/file', (c) => {
    const text = repoFile(root, c.req.param('name'), c.req.query('path') ?? '');
    return text === null ? c.json({ error: 'no such file' }, 404) : c.text(text);
  });
  app.get('/api/repos/:name', (c) => {
    const view = repoView(root, c.req.param('name'));
    return view ? c.json(view) : c.json({ error: 'no such repository' }, 404);
  });

  if (daemon) {
    app.post('/api/program', async (c) => op(c, async () => daemon.createProgram((await body(c)).settings)));
    app.patch('/api/settings', async (c) => op(c, async () => daemon.changeSettings(await body(c))));
    app.post('/api/lead', async (c) => op(c, async () => daemon.startLead(await body(c))));
    // `via` names a tool sending on the owner's behalf, so the record tells it
    // from what the owner wrote.
    app.post('/api/lead/say', async (c) => op(c, async () => {
      const b = await body(c);
      return daemon.say(b.text, typeof b.via === 'string' && b.via.trim() ? b.via.trim().slice(0, 40) : undefined);
    }));
    app.post('/api/lead/goal', async (c) => op(c, async () => daemon.steer((await body(c)).condition)));
    app.post('/api/lead/resume', async (c) => op(c, async () => ({ text: await daemon.resumeLead() })));
    app.post('/api/projects/:name/approve', async (c) => op(c, async () => daemon.approveProject(c.req.param('name'), (await body(c)).budget)));
    app.post('/api/stop', async (c) => op(c, async () => daemon.stopAll('stopped by the owner')));
  }

  app.use('/*', serveStatic({ root: ui, rewriteRequestPath: (p) => p }));
  app.get('*', serveStatic({ root: ui, path: 'index.html' }));

  return {
    app,
    loginCode: () => {
      const code = randomBytes(16).toString('base64url');
      codes.add(code);
      return code;
    },
    close: () => rmSync(ui, { recursive: true, force: true }),
  };
}

export function listen(app: Hono, port: number, hostname = '127.0.0.1'): Promise<ServerType & { port: number }> {
  return new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port, hostname }, (info) => resolve(Object.assign(server, { port: info.port })));
  });
}
