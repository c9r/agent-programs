import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseFrame, type Frame } from "../relay/src/frame.ts";
import { stringField } from "./json.ts";

/**
 * Node's WebSocket, which takes headers. A program that includes the DOM lib,
 * as the fixtures' does, types the global as the browser's, which takes only
 * protocols; at run time it is always Node's. The second parameter admits
 * both, so the cast holds under either lib.
 */
const NodeWebSocket = WebSocket as new (
  url: string,
  init: string | string[] | { headers: Record<string, string> },
) => WebSocket;

/** Where the daemon finds the relay, and the key that lets it take a channel. Kept out of every repository. */
export interface RelayConfig {
  /** The relay Worker, such as https://agent-programs-relay.example.workers.dev. */
  url: string;
  key: string;
}

export const RELAY_CONFIG = join(homedir(), ".agent-programs", "relay.json");

export function readRelayConfig(path = RELAY_CONFIG): RelayConfig | null {
  try {
    const c: unknown = JSON.parse(readFileSync(path, "utf8"));
    const url = stringField(c, "url");
    const key = stringField(c, "key");
    return url !== undefined && key !== undefined
      ? { url: url.replace(/\/$/, ""), key }
      : null;
  } catch {
    return null;
  }
}

/** One request from the relay: its body as it arrives, and its answer's window. */
interface Exchange {
  /** Body chunks the handler hasn't read yet; `more` wakes the read waiting on one. */
  queue: Uint8Array[];
  ended: boolean;
  more: (() => void) | null;
  abort: AbortController;
  /**
   * The request the handler has. Node's Request follows `abort` only through a
   * weak reference to its own controller, which the request holds: kept here,
   * a handler that waits on nothing rooted still hears the caller go.
   */
  req: Request | null;
  /** The answer's bytes the relay has acked; `room` wakes the send waiting on them. */
  acked: number;
  room: (() => void) | null;
}

const CHUNK = 192 * 1024;
/** The relay's window (relay/src/index.ts): bytes of one body sent ahead of the reader's acks. */
const WINDOW = 2 * 1024 * 1024;
const PING_MS = 20_000;
/** A socket that has carried nothing, not even the relay's pong, for this long is gone. */
const SILENT_MS = 3 * PING_MS;

export interface RelayLink {
  /** Where agents reach the daemon: https://<relay>/<channel>. */
  readonly base: string;
  /** Resolves once the socket is first open; rejects if it can't open within 30 s. */
  readonly ready: Promise<void>;
  close(): void;
}

/**
 * Holds the daemon's socket to its relay channel and serves each request that
 * arrives on it with `handle`, as if it had come to the agents' port. The link
 * reconnects for as long as the daemon runs, including after a socket that
 * went silent; requests in flight when a socket drops fail, and their callers
 * retry.
 */
export function linkRelay(
  config: RelayConfig,
  channel: string,
  handle: (req: Request) => Promise<Response>,
): RelayLink {
  const base = `${config.url}/${channel}`;
  let ws: WebSocket | null = null;
  let closed = false;
  let delay = 1000;
  let ping: NodeJS.Timeout | undefined;
  let heard = 0;
  let opened!: () => void;
  const ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `the relay at ${config.url} did not accept the daemon within 30 s`,
          ),
        ),
      30_000,
    );
    opened = () => {
      clearTimeout(timer);
      resolve();
    };
  });
  const exchanges = new Map<string, Exchange>();

  const open = () => {
    if (closed) return;
    // Node's WebSocket takes headers, which a browser's doesn't.
    const sock = new NodeWebSocket(`${base.replace(/^http/, "ws")}/connect`, {
      headers: { authorization: `Bearer ${config.key}` },
    });
    ws = sock;
    sock.addEventListener("open", () => {
      delay = 1000;
      heard = Date.now();
      opened();
      ping = setInterval(() => {
        if (Date.now() - heard < SILENT_MS) send(sock, { t: "ping" });
        else {
          // A half-open socket never closes by itself: let it go and dial again.
          lost(sock);
          sock.close();
        }
      }, PING_MS);
    });
    sock.addEventListener("message", (ev) => {
      heard = Date.now();
      receive(sock, String(ev.data));
    });
    sock.addEventListener("close", () => lost(sock));
    sock.addEventListener("error", () => {});
  };

  /** Fails what was in flight on a socket that's gone, and dials again. */
  const lost = (sock: WebSocket) => {
    if (ws !== sock) return;
    ws = null;
    clearInterval(ping);
    for (const x of exchanges.values()) x.abort.abort("the relay disconnected");
    exchanges.clear();
    if (!closed) setTimeout(open, delay);
    delay = Math.min(delay * 2, 30_000);
  };

  const receive = (sock: WebSocket, raw: string) => {
    const f = parseFrame(raw);
    if (f === null) return;
    if (f.t === "ping") {
      send(sock, { t: "pong" });
      return;
    }
    if (f.t === "pong" || f.t === "res") return;
    if (f.t === "req") return void serve(sock, f);
    const x = exchanges.get(f.id);
    if (!x) return;
    if (f.t === "data") x.queue.push(Buffer.from(f.b64, "base64"));
    else if (f.t === "end") x.ended = true;
    else if (f.t === "ack") x.acked += f.n;
    else if (f.t === "abort") {
      exchanges.delete(f.id);
      x.abort.abort(f.reason ?? "the caller went away");
    }
    wake(x);
  };

  const serve = async (sock: WebSocket, f: Extract<Frame, { t: "req" }>) => {
    const abort = new AbortController();
    const x: Exchange = {
      queue: [],
      ended: false,
      more: null,
      abort,
      req: null,
      acked: 0,
      room: null,
    };
    abort.signal.addEventListener("abort", () => wake(x));
    exchanges.set(f.id, x);
    const hasBody = f.method !== "GET" && f.method !== "HEAD";
    // Read as the handler asks for it, and acked as it's read, so the relay
    // sends no faster than the handler takes it.
    const body = new ReadableStream<Uint8Array>(
      {
        pull: async (c) => {
          while (!x.queue.length && !x.ended && !abort.signal.aborted)
            await new Promise<void>((resolve) => (x.more = resolve));
          const next = x.queue.shift();
          if (next !== undefined) {
            c.enqueue(next);
            send(sock, { t: "ack", id: f.id, n: next.byteLength });
          } else if (abort.signal.aborted) c.error(abort.signal.reason);
          else c.close();
        },
      },
      { highWaterMark: 0 },
    );
    try {
      // A request body that streams needs `duplex`, which Node's RequestInit
      // has and the DOM lib's, which the fixtures' program includes, lacks.
      const init: RequestInit & { duplex: "half" } = {
        method: f.method,
        headers: f.headers,
        ...(hasBody ? { body } : {}),
        signal: abort.signal,
        duplex: "half",
      };
      const req = new Request(`http://relay${f.path}`, init);
      x.req = req;
      const res = await handle(req);
      send(sock, {
        t: "res",
        id: f.id,
        status: res.status,
        headers: [...res.headers],
      });
      let sent = 0;
      if (res.body) {
        reading: for await (const chunk of res.body) {
          // A response's body is bytes, though Node types its chunks as any.
          const piece: unknown = chunk;
          if (!(piece instanceof Uint8Array)) continue;
          for (let i = 0; i < piece.byteLength; i += CHUNK) {
            while (sent - x.acked >= WINDOW && !abort.signal.aborted)
              await new Promise<void>((resolve) => (x.room = resolve));
            if (abort.signal.aborted) break reading;
            const part = piece.subarray(i, i + CHUNK);
            send(sock, {
              t: "data",
              id: f.id,
              b64: Buffer.from(part).toString("base64"),
            });
            sent += part.byteLength;
          }
        }
      }
      send(
        sock,
        abort.signal.aborted
          ? { t: "abort", id: f.id }
          : { t: "end", id: f.id },
      );
    } catch (err) {
      send(sock, {
        t: "abort",
        id: f.id,
        reason: err instanceof Error ? err.message : String(err),
      });
    } finally {
      exchanges.delete(f.id);
    }
  };

  open();
  return {
    base,
    ready,
    close() {
      closed = true;
      clearInterval(ping);
      ws?.close();
    },
  };
}

/** Lets an exchange's waiting read and waiting send look again. */
function wake(x: Exchange): void {
  x.more?.();
  x.more = null;
  x.room?.();
  x.room = null;
}

function send(sock: WebSocket, f: Frame): void {
  if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify(f));
}
