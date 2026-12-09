import { randomBytes, timingSafeEqual } from 'node:crypto';
import { serve, type ServerType } from '@hono/node-server';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { streamSSE } from 'hono/streaming';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Refusal, programServer } from '@ap/mcp';
import type { Daemon } from './daemon.ts';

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
 * The agents' port: the `program` MCP server, one stateless request at a
 * time, with the caller identified by its token.
 */
export function agentApp(daemon: Daemon): Hono {
  const app = new Hono();
  app.all('/mcp', async (c) => {
    const agent = daemon.store.agentForToken(bearer(c));
    if (!agent) return c.json({ error: 'unknown agent token' }, 401);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await programServer(daemon, agent).connect(transport);
    return transport.handleRequest(c.req.raw);
  });
  return app;
}

/**
 * The owner's port: the only way to approve a project, change the program's
 * settings, or steer the program lead. Its token lives only in the daemon's
 * memory; a browser gets it through a one-time login link.
 */
export function ownerApp(daemon: Daemon, token: string): { app: Hono; loginCode: () => string } {
  const app = new Hono();
  const codes = new Set<string>();

  app.get('/login/:code', (c) => {
    const code = c.req.param('code');
    if (!codes.delete(code)) return c.text('This login link has been used or never existed.', 403);
    setCookie(c, 'ap_owner', token, { httpOnly: true, sameSite: 'Strict', path: '/' });
    return c.redirect(c.req.query('next') ?? '/');
  });

  app.use('/api/*', async (c, next) => {
    const presented = bearer(c) || getCookie(c, 'ap_owner') || '';
    if (!same(presented, token)) return c.json({ error: 'owner token required' }, 401);
    await next();
  });

  app.get('/api/state', (c) => c.json(daemon.state));
  app.get('/api/events', (c) => c.json(daemon.store.events(Number(c.req.query('after') ?? 0))));
  app.get('/api/events/stream', (c) => streamSSE(c, async (stream) => {
    let after = Number(c.req.query('after') ?? c.req.header('last-event-id') ?? 0);
    const queue: string[] = [];
    let wake: (() => void) | null = null;
    const off = daemon.store.subscribe((e) => { queue.push(JSON.stringify(e)); wake?.(); });
    stream.onAbort(() => { off(); wake?.(); });
    for (const e of daemon.store.events(after)) {
      await stream.writeSSE({ id: String(e.seq), data: JSON.stringify(e) });
      after = e.seq;
    }
    while (!stream.aborted) {
      if (!queue.length) await new Promise<void>((r) => { wake = r; setTimeout(r, 15000); });
      wake = null;
      for (const data of queue.splice(0)) {
        const seq = JSON.parse(data).seq as number;
        if (seq > after) await stream.writeSSE({ id: String(seq), data });
      }
      if (!queue.length) await stream.writeSSE({ event: 'ping', data: '' });
    }
  }));

  app.post('/api/program', async (c) => op(c, async () => daemon.createProgram((await body(c)).settings)));
  app.patch('/api/settings', async (c) => op(c, async () => daemon.changeSettings(await body(c))));
  app.post('/api/lead', async (c) => op(c, async () => daemon.startLead(await body(c))));
  app.post('/api/lead/say', async (c) => op(c, async () => daemon.say((await body(c)).text)));
  app.post('/api/lead/goal', async (c) => op(c, async () => daemon.steer((await body(c)).condition)));
  app.post('/api/projects/:name/approve', async (c) => op(c, async () => daemon.approveProject(c.req.param('name'), (await body(c)).budget)));
  app.post('/api/stop', async (c) => op(c, async () => daemon.stopAll('stopped by the owner')));

  return {
    app,
    loginCode: () => {
      const code = randomBytes(16).toString('base64url');
      codes.add(code);
      return code;
    },
  };
}

export function listen(app: Hono, port: number, hostname = '127.0.0.1'): Promise<ServerType & { port: number }> {
  return new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port, hostname }, (info) => resolve(Object.assign(server, { port: info.port })));
  });
}
