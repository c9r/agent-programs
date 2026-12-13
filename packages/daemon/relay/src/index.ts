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
// Frames are JSON text. A request is `req`, then its body as `data` chunks,
// then `end`; the answer is `res`, `data` chunks, `end`. Either side may send
// `abort`. Chunks stay well under a Durable Object's WebSocket message limit.
import { DurableObject } from "cloudflare:workers";

interface Env {
  RELAY: DurableObjectNamespace<Relay>;
  /** The daemon's key: only a holder may take a channel. */
  RELAY_KEY: string;
}

type Frame =
  | {
      t: "req";
      id: string;
      method: string;
      path: string;
      headers: [string, string][];
    }
  | { t: "res"; id: string; status: number; headers: [string, string][] }
  | { t: "data"; id: string; b64: string }
  | { t: "end"; id: string }
  | { t: "abort"; id: string; reason?: string }
  | { t: "ping" }
  | { t: "pong" };

const CHUNK = 192 * 1024;
const CHANNEL = /^[a-z0-9-]{8,64}$/;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const [, channel] = url.pathname.split("/");
    if (!channel || !CHANNEL.test(channel))
      return new Response("agent-programs relay\n", { status: 404 });
    return env.RELAY.get(env.RELAY.idFromName(channel)).fetch(req);
  },
} satisfies ExportedHandler<Env>;

interface Pending {
  /** Feeds the answer's body, which `body` reads out to the caller. */
  writer: WritableStreamDefaultWriter<Uint8Array>;
  body: ReadableStream<Uint8Array>;
  answer: (r: Response) => void;
  answered: boolean;
}

export class Relay extends DurableObject<Env> {
  private daemon: WebSocket | null = null;
  private readonly pending = new Map<string, Pending>();

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const rest = url.pathname.split("/").slice(2).join("/");
    if (rest === "connect") return this.accept(req);
    return this.forward(req, `/${rest}${url.search}`);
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
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    // A daemon that reconnects replaces the old socket; what was in flight on
    // it is lost.
    this.drop("the daemon reconnected");
    this.daemon?.close(1012, "replaced");
    this.daemon = server;
    server.addEventListener("message", (ev) => this.receive(server, ev.data));
    const gone = () => {
      if (this.daemon === server) {
        this.daemon = null;
        this.drop("the daemon disconnected");
      }
    };
    // Answer the daemon's close, or its socket waits on the closing handshake.
    server.addEventListener("close", (ev) => {
      gone();
      try {
        server.close(ev.code === 1005 ? 1000 : ev.code, "closing");
      } catch {
        /* already closed */
      }
    });
    server.addEventListener("error", gone);
    return new Response(null, { status: 101, webSocket: client });
  }

  private async forward(req: Request, path: string): Promise<Response> {
    const daemon = this.daemon;
    if (!daemon)
      return new Response("the program is not connected\n", { status: 503 });
    const id = crypto.randomUUID();
    const { readable, writable } = new TransformStream<
      Uint8Array,
      Uint8Array
    >();
    const answer = new Promise<Response>((resolve) => {
      this.pending.set(id, {
        writer: writable.getWriter(),
        body: readable,
        answer: resolve,
        answered: false,
      });
    });
    const send = (f: Frame) => daemon.send(JSON.stringify(f));
    send({
      t: "req",
      id,
      method: req.method,
      path,
      headers: [...req.headers].filter(([k]) => !k.startsWith("cf-")),
    });
    // A caller that gives up cancels its request at the daemon, as a closed
    // connection would.
    req.signal?.addEventListener("abort", () => {
      if (this.pending.delete(id))
        send({ t: "abort", id, reason: "the caller went away" });
    });
    void (async () => {
      try {
        if (req.body) {
          for await (const chunk of chunks(req.body))
            send({ t: "data", id, b64: toB64(chunk) });
        }
        send({ t: "end", id });
      } catch (err) {
        send({ t: "abort", id, reason: String(err) });
      }
    })();
    return answer;
  }

  private receive(ws: WebSocket, raw: string | ArrayBuffer): void {
    if (typeof raw !== "string") return;
    const f = JSON.parse(raw) as Frame;
    if (f.t === "ping") return ws.send(JSON.stringify({ t: "pong" }));
    if (f.t === "pong" || f.t === "req") return;
    const p = this.pending.get(f.id);
    if (!p) return;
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
      void p.writer.write(fromB64(f.b64));
    } else if (f.t === "end") {
      this.pending.delete(f.id);
      void p.writer.close();
    } else if (f.t === "abort") {
      this.pending.delete(f.id);
      this.fail(p, f.reason ?? "the daemon aborted the request");
    }
  }

  private fail(p: Pending, reason: string): void {
    if (!p.answered) {
      p.answered = true;
      p.answer(new Response(`${reason}\n`, { status: 502 }));
    }
    void p.writer.abort(reason).catch(() => {});
  }

  private drop(reason: string): void {
    for (const p of this.pending.values()) this.fail(p, reason);
    this.pending.clear();
  }
}

/** Re-chunks a body into pieces no larger than CHUNK. */
async function* chunks(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<Uint8Array> {
  for await (const piece of body) {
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
