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

interface Inbound {
  body: ReadableStreamDefaultController<Uint8Array> | null;
  abort: AbortController;
}

const CHUNK = 192 * 1024;
const PING_MS = 20_000;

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
 * reconnects for as long as the daemon runs; requests in flight when a socket
 * drops fail, and their callers retry.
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
  const inbound = new Map<string, Inbound>();

  const open = () => {
    if (closed) return;
    // Node's WebSocket takes headers, which a browser's doesn't.
    const sock = new NodeWebSocket(`${base.replace(/^http/, "ws")}/connect`, {
      headers: { authorization: `Bearer ${config.key}` },
    });
    ws = sock;
    sock.addEventListener("open", () => {
      delay = 1000;
      opened();
      ping = setInterval(() => send(sock, { t: "ping" }), PING_MS);
    });
    sock.addEventListener("message", (ev) => receive(sock, String(ev.data)));
    sock.addEventListener("close", () => {
      clearInterval(ping);
      for (const r of inbound.values()) r.abort.abort("the relay disconnected");
      inbound.clear();
      if (ws === sock) ws = null;
      if (!closed) setTimeout(open, delay);
      delay = Math.min(delay * 2, 30_000);
    });
    sock.addEventListener("error", () => {});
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
    const r = inbound.get(f.id);
    if (!r) return;
    if (f.t === "data") r.body?.enqueue(Buffer.from(f.b64, "base64"));
    else if (f.t === "end") {
      r.body?.close();
      r.body = null;
    } else if (f.t === "abort") {
      inbound.delete(f.id);
      r.abort.abort(f.reason ?? "the caller went away");
    }
  };

  const serve = async (sock: WebSocket, f: Extract<Frame, { t: "req" }>) => {
    const abort = new AbortController();
    const entry: Inbound = { body: null, abort };
    inbound.set(f.id, entry);
    const hasBody = f.method !== "GET" && f.method !== "HEAD";
    const body = new ReadableStream<Uint8Array>({
      start: (c) => {
        entry.body = c;
      },
    });
    if (!hasBody) {
      // The relay still sends `end`; there's nothing to read.
      entry.body = null;
    }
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
      const res = await handle(req);
      send(sock, {
        t: "res",
        id: f.id,
        status: res.status,
        headers: [...res.headers],
      });
      if (res.body) {
        for await (const chunk of res.body) {
          if (abort.signal.aborted) break;
          // A response's body is bytes, though Node types its chunks as any.
          const piece: unknown = chunk;
          if (!(piece instanceof Uint8Array)) continue;
          for (let i = 0; i < piece.byteLength; i += CHUNK)
            send(sock, {
              t: "data",
              id: f.id,
              b64: Buffer.from(piece.subarray(i, i + CHUNK)).toString("base64"),
            });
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
      inbound.delete(f.id);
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

function send(sock: WebSocket, f: Frame): void {
  if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify(f));
}
