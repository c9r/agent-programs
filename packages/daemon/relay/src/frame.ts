/**
 * The frames the relay and the daemon exchange over their WebSocket, as JSON
 * text. A request is `req`, then its body as `data` chunks, then `end`; the
 * answer is `res`, `data` chunks, `end`. Either side may send `abort`. Both
 * the relay Worker and the daemon read frames here, so each checks what the
 * other sends the same way.
 */
export type Frame =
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isHeaders(value: unknown): value is [string, string][] {
  return (
    Array.isArray(value) &&
    value.every(
      (h) =>
        Array.isArray(h) &&
        h.length === 2 &&
        typeof h[0] === "string" &&
        typeof h[1] === "string",
    )
  );
}

/** The frame JSON text holds; null for anything that isn't one. */
export function parseFrame(raw: string): Frame | null {
  let f: unknown;
  try {
    f = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(f)) return null;
  if (f.t === "ping" || f.t === "pong") return { t: f.t };
  const id = f.id;
  if (typeof id !== "string") return null;
  switch (f.t) {
    case "req":
      return typeof f.method === "string" &&
        typeof f.path === "string" &&
        isHeaders(f.headers)
        ? { t: "req", id, method: f.method, path: f.path, headers: f.headers }
        : null;
    case "res":
      return typeof f.status === "number" && isHeaders(f.headers)
        ? { t: "res", id, status: f.status, headers: f.headers }
        : null;
    case "data":
      return typeof f.b64 === "string" ? { t: "data", id, b64: f.b64 } : null;
    case "end":
      return { t: "end", id };
    case "abort":
      if (typeof f.reason === "string")
        return { t: "abort", id, reason: f.reason };
      return f.reason === undefined ? { t: "abort", id } : null;
    default:
      return null;
  }
}
