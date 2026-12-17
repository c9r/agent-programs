// The relay: the daemon's public endpoint, for agents in Claude Code cloud
// sessions.
//
// The daemon runs on the owner's machine, where nothing outside can reach it.
// So it connects out, holding one WebSocket to a Durable Object named for its
// channel, and every request an agent sends to https://<relay>/<channel>/...
// travels down that socket to the daemon and its answer comes back up. The
// relay holds only the key that lets the daemon take a channel, and decides
// nothing: who an agent is, and what it may do, is the daemon's call.
//
// Frames are JSON text (frame.ts). A request is `req`, then its body as `data`
// chunks, then `end`; the answer is `res`, `data` chunks, `end`. Either side
// may send `abort`. Each body flows within a window the reader opens with
// `ack`s, so a slow reader slows its sender instead of filling the object's
// memory. Chunks stay well under a Durable Object's WebSocket message limit.
//
// The socket is accepted for hibernation: between requests the object leaves
// memory and the socket stays up, and the daemon's keepalive is answered
// without waking it.
import { DurableObject } from "cloudflare:workers";
import { parseFrame, type Frame } from "./frame.ts";

interface Env {
  RELAY: DurableObjectNamespace<Relay>;
  /** The daemon's key: only a holder may take a channel. */
  RELAY_KEY: string;
}

const CHUNK = 192 * 1024;
/**
 * The bytes of one body either side sends ahead of the other's acks: ten
 * chunks, enough to keep a pack moving across a round trip, and few enough
 * that many slow readers at once stay far inside the object's memory.
 */
const WINDOW = 2 * 1024 * 1024;
/**
 * How long a caller waits on the daemon, for its answer or for the next of an
 * answer's chunks, before it gets a 504: Cloudflare's own wait for an origin.
 * Any frame of the exchange, an ack included, starts the wait again.
 */
const WAIT_MS = 100_000;
const CHANNEL = /^[a-z0-9-]{8,64}$/;
// The daemon's keepalive, byte for byte, as its link sends it (src/relay.ts).
const PING = JSON.stringify({ t: "ping" } satisfies Frame);
const PONG = JSON.stringify({ t: "pong" } satisfies Frame);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const [, channel] = url.pathname.split("/");
    if (channel === undefined || !CHANNEL.test(channel))
      return new Response("agent-programs relay\n", { status: 404 });
    return env.RELAY.get(env.RELAY.idFromName(channel)).fetch(req);
  },
} satisfies ExportedHandler<Env>;

/** A request in flight: the socket it went down, and its answer coming back. */
interface Pending {
  ws: WebSocket;
  /** Feeds the answer's body, which `body` reads out to the caller. */
  writer: WritableStreamDefaultWriter<Uint8Array>;
  body: ReadableStream<Uint8Array>;
  answer: (r: Response) => void;
  answered: boolean;
  /** The request body's bytes the daemon has acked, and the sender waiting for more. */
  acked: number;
  wake: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | null;
}

export class Relay extends DurableObject<Env> {
  // Requests in flight keep the object in memory, so these never outlive a hibernation.
  private readonly pending = new Map<string, Pending>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  override async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const rest = url.pathname.split("/").slice(2).join("/");
    if (rest === "connect") return this.accept(req);
    return this.forward(req, `/${rest}${url.search}`);
  }

  /** The daemon's socket: the newest one open, which a hibernation keeps. */
  private daemon(): WebSocket | null {
    let newest: WebSocket | null = null;
    let at = -1;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const t = Number(this.ctx.getTags(ws)[0] ?? "0");
      if (t > at) {
        at = t;
        newest = ws;
      }
    }
    return newest;
  }

  private accept(req: Request): Response {
    if (req.headers.get("upgrade") !== "websocket")
      return new Response("expected a WebSocket", { status: 426 });
    if (
      !this.env.RELAY_KEY ||
      !same(
        req.headers.get("authorization") ?? "",
        `Bearer ${this.env.RELAY_KEY}`,
      )
    ) {
      return new Response("not the daemon", { status: 401 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    // A daemon that reconnects replaces the old socket; what was in flight on
    // it is lost.
    for (const old of this.ctx.getWebSockets()) {
      this.gone(old, "the daemon reconnected");
      try {
        old.close(1012, "replaced");
      } catch {
        /* already closed */
      }
    }
    // Tagged with when it came, so the newest is the daemon's.
    this.ctx.acceptWebSocket(server, [String(Date.now())]);
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message === "string") this.receive(ws, message);
  }

  // Answer the daemon's close, or its socket waits on the closing handshake.
  override webSocketClose(ws: WebSocket, code: number) {
    this.gone(ws, "the daemon disconnected");
    try {
      ws.close(code === 1005 ? 1000 : code, "closing");
    } catch {
      /* already closed */
    }
  }

  override webSocketError(ws: WebSocket) {
    this.gone(ws, "the daemon disconnected");
  }

  private async forward(req: Request, path: string): Promise<Response> {
    const ws = this.daemon();
    if (!ws)
      return new Response("the program is not connected\n", { status: 503 });
    const id = crypto.randomUUID();
    const { readable, writable } = new TransformStream<
      Uint8Array,
      Uint8Array
    >();
    let answer!: (r: Response) => void;
    const answered = new Promise<Response>((resolve) => (answer = resolve));
    const p: Pending = {
      ws,
      writer: writable.getWriter(),
      body: readable,
      answer,
      answered: false,
      acked: 0,
      wake: null,
      timer: null,
    };
    this.pending.set(id, p);
    this.wait(id, p);
    send(ws, {
      t: "req",
      id,
      method: req.method,
      path,
      headers: [...req.headers].filter(([k]) => !k.startsWith("cf-")),
    });
    // A caller that gives up cancels its request at the daemon, as a closed
    // connection would.
    req.signal?.addEventListener("abort", () => {
      if (this.finish(id, p))
        send(ws, { t: "abort", id, reason: "the caller went away" });
    });
    void (async () => {
      try {
        let sent = 0;
        if (req.body) {
          for await (const chunk of chunks(req.body)) {
            while (sent - p.acked >= WINDOW && this.pending.get(id) === p)
              await new Promise<void>((resolve) => (p.wake = resolve));
            // The answer came, or the exchange ended, before the body was all sent.
            if (this.pending.get(id) !== p) return;
            send(ws, { t: "data", id, b64: toB64(chunk) });
            sent += chunk.byteLength;
          }
        }
        if (this.pending.get(id) === p) send(ws, { t: "end", id });
      } catch (err) {
        if (this.finish(id, p)) {
          send(ws, { t: "abort", id, reason: String(err) });
          this.fail(p, "the request's body failed", 502);
        }
      }
    })();
    return answered;
  }

  private receive(ws: WebSocket, raw: string): void {
    const f = parseFrame(raw);
    if (f === null) return;
    // The auto-response answers a ping byte for byte; this covers any other spelling.
    if (f.t === "ping") {
      send(ws, { t: "pong" });
      return;
    }
    if (f.t === "pong" || f.t === "req") return;
    const id = f.id;
    const p = this.pending.get(id);
    if (!p || p.ws !== ws) return;
    this.wait(id, p);
    if (f.t === "res") {
      p.answered = true;
      // The daemon's answer passes through; its body follows as data frames.
      const empty = f.status === 204 || f.status === 304;
      p.answer(
        new Response(empty ? null : p.body, {
          status: f.status,
          headers: f.headers,
        }),
      );
    } else if (f.t === "data") {
      const bytes = fromB64(f.b64);
      // Acked once the caller's stream takes it, which is as fast as the caller reads.
      p.writer.write(bytes).then(
        () => {
          if (this.pending.get(id) !== p) return;
          send(ws, { t: "ack", id, n: bytes.byteLength });
          this.wait(id, p);
        },
        () => {},
      );
    } else if (f.t === "ack") {
      p.acked += f.n;
      p.wake?.();
      p.wake = null;
    } else if (f.t === "end") {
      this.finish(id, p);
      void p.writer.close().catch(() => {});
    } else if (f.t === "abort") {
      this.finish(id, p);
      this.fail(p, f.reason ?? "the daemon aborted the request", 502);
    }
  }

  /** (Re)starts the caller's wait on the daemon. */
  private wait(id: string, p: Pending): void {
    clearTimeout(p.timer);
    p.timer = setTimeout(() => {
      if (!this.finish(id, p)) return;
      send(p.ws, { t: "abort", id, reason: "the caller's wait ran out" });
      this.fail(p, "the program did not answer in time", 504);
    }, WAIT_MS);
  }

  /** Ends an exchange; false if it had already ended. */
  private finish(id: string, p: Pending): boolean {
    if (this.pending.get(id) !== p) return false;
    this.pending.delete(id);
    clearTimeout(p.timer);
    p.wake?.();
    p.wake = null;
    return true;
  }

  private fail(p: Pending, reason: string, status: number): void {
    if (!p.answered) {
      p.answered = true;
      p.answer(new Response(`${reason}\n`, { status }));
    }
    void p.writer.abort(reason).catch(() => {});
  }

  /** Fails what was in flight on a socket that's gone. */
  private gone(ws: WebSocket, reason: string): void {
    for (const [id, p] of this.pending)
      if (p.ws === ws && this.finish(id, p)) this.fail(p, reason, 502);
  }
}

function send(ws: WebSocket, f: Frame): void {
  try {
    ws.send(JSON.stringify(f));
  } catch {
    /* closed: its exchanges fail with it */
  }
}

/** Re-chunks a body into pieces no larger than CHUNK. */
async function* chunks(
  body: ReadableStream<unknown>,
): AsyncGenerator<Uint8Array> {
  for await (const piece of body) {
    // A request's body is bytes.
    if (!(piece instanceof Uint8Array)) continue;
    for (let i = 0; i < piece.byteLength; i += CHUNK)
      yield piece.subarray(i, i + CHUNK);
  }
}

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
