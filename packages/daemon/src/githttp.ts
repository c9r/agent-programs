import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

/**
 * Serves the program's bare repositories over git's smart HTTP protocol, for
 * agents whose clones live elsewhere, in cloud sessions. `git http-backend`
 * does the protocol; this only speaks CGI to it. The caller is already
 * identified: `REMOTE_USER` names it, which turns pushing on and which the
 * repositories' post-receive hook records as the pusher. `served` hears how
 * many bytes each answer's body came to once it has been sent.
 */
export async function gitHttp(
  req: Request,
  repos: string,
  path: string,
  agent: string,
  served?: (bytes: number) => void,
): Promise<Response> {
  if (
    !/^\/[A-Za-z0-9._-]+\.git\/(info\/refs|git-upload-pack|git-receive-pack|HEAD)$/.test(
      path,
    )
  ) {
    return new Response("not a git request\n", { status: 404 });
  }
  const url = new URL(req.url);
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    GIT_PROJECT_ROOT: repos,
    GIT_HTTP_EXPORT_ALL: "1",
    GIT_CONFIG_NOSYSTEM: "1",
    PATH_INFO: path,
    REQUEST_METHOD: req.method,
    QUERY_STRING: url.search.slice(1),
    CONTENT_TYPE: req.headers.get("content-type") ?? "",
    REMOTE_USER: agent,
    REMOTE_ADDR: "127.0.0.1",
  };
  const encoding = req.headers.get("content-encoding");
  if (encoding !== null && encoding !== "")
    env.HTTP_CONTENT_ENCODING = encoding;
  const protocol = req.headers.get("git-protocol");
  if (protocol !== null && protocol !== "") env.GIT_PROTOCOL = protocol;

  const child = spawn("git", ["http-backend"], {
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d));
  child.on("error", () => {});
  req.signal.addEventListener("abort", () => child.kill());
  if (req.body)
    // The global Request is the DOM's in a program with the DOM lib, as the
    // fixtures' is; at run time its body is Node's web stream.
    // A push can be cut off partway, which is an error of the request's side: both
    // sides' are caught here, since one nobody catches ends the daemon.
    pipeline(
      Readable.fromWeb(req.body as NodeReadableStream<Uint8Array>),
      child.stdin,
    ).catch(() => child.kill());
  else child.stdin.end();

  // CGI: header lines, a blank line, then the body.
  const reader = child.stdout[Symbol.asyncIterator]();
  let buf = Buffer.alloc(0);
  let split = -1;
  while (split < 0) {
    const next = await reader.next();
    if (next.done === true)
      return new Response(`git http-backend failed: ${stderr}\n`, {
        status: 500,
      });
    // A stdout without an encoding yields Buffers; Node types its iterator
    // as yielding anything.
    buf = Buffer.concat([buf, next.value as Buffer]);
    split = buf.indexOf("\r\n\r\n");
  }
  const headers = new Headers();
  let status = 200;
  for (const line of buf.subarray(0, split).toString("latin1").split("\r\n")) {
    const i = line.indexOf(":");
    if (i < 0) continue;
    const k = line.slice(0, i).trim(),
      v = line.slice(i + 1).trim();
    if (k.toLowerCase() === "status") status = Number.parseInt(v, 10);
    else headers.append(k, v);
  }
  const rest = buf.subarray(split + 4);
  let bytes = rest.length;
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      if (rest.length) c.enqueue(new Uint8Array(rest));
      for (
        let next = await reader.next();
        next.done !== true;
        next = await reader.next()
      ) {
        const chunk = next.value as Buffer; // Buffers, as above.
        bytes += chunk.length;
        c.enqueue(new Uint8Array(chunk));
      }
      c.close();
      served?.(bytes);
    },
  });
  return new Response(body, { status, headers });
}
