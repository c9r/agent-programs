// A reference for the battery, not a candidate host: stock `git http-backend`
// behind the charter's acceptance interface, so the battery's own checks can be
// shown right before it judges what the program builds.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { execFileSync } from "node:child_process";

// Faults, switched on by faults.json beside this file, show the battery fails a
// host for each one: see check-battery.ts. `slowfront` isn't one: like a front
// proxy whose backend is starting, the host listens and prints ready at once
// but answers 502 for its first few seconds, which the battery must wait out.
type Fault = "open" | "author" | "v0" | "nofilter" | "slowfront";
const faultsFile = new URL("./faults.json", import.meta.url);
const faults: unknown = existsSync(faultsFile)
  ? JSON.parse(readFileSync(faultsFile, "utf8"))
  : {};
const fault = (name: Fault): boolean =>
  isRecord(faults) && faults[name] === true;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** An array's string elements; none for anything else. */
function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

const root = mkdtempSync(join(tmpdir(), "githost-ref-"));
const admin = process.env.ACCEPTANCE_TOKEN ?? "";
const agents = new Map<string, string>();
const acl = new Map<string, { writers: Set<string>; readers: Set<string> }>();
const logFile = (repo: string) => join(root, `${repo}.log`);

const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const read = (req: IncomingMessage) =>
  new Promise<string>((r) => {
    let s = "";
    req.on("data", (d) => (s += d));
    req.on("end", () => r(s));
  });

function who(req: IncomingMessage): string | null {
  const m = /^Basic (.+)$/.exec(req.headers.authorization ?? "");
  if (!m) return null;
  const [name, token] = Buffer.from(m[1]!, "base64").toString().split(":");
  return name !== undefined &&
    name !== "" &&
    token !== undefined &&
    token !== "" &&
    agents.has(name) &&
    same(agents.get(name)!, token)
    ? name
    : null;
}

const started = Date.now();
async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (fault("slowfront") && Date.now() - started < 8000) {
    json(res, 502, { error: "the gateway is starting" });
    return;
  }
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname.startsWith("/acceptance/")) {
    if (!admin || !same(req.headers.authorization ?? "", `Bearer ${admin}`)) {
      json(res, 401, { error: "not the administrator" });
      return;
    }
    if (req.method === "POST" && url.pathname === "/acceptance/agents") {
      const body: unknown = JSON.parse(await read(req));
      const name = String(isRecord(body) ? body.name : undefined);
      const token = randomBytes(18).toString("base64url");
      agents.set(name, token);
      json(res, 200, { name, token });
      return;
    }
    if (req.method === "POST" && url.pathname === "/acceptance/repos") {
      const body: unknown = JSON.parse(await read(req));
      const fields = isRecord(body) ? body : {};
      const name = String(fields.name);
      const writers = strings(fields.writers);
      const readers = strings(fields.readers);
      const dir = join(root, `${name}.git`);
      execFileSync("git", [
        "init",
        "--quiet",
        "--bare",
        "--initial-branch=main",
        dir,
      ]);
      if (!fault("nofilter"))
        execFileSync("git", [
          "-C",
          dir,
          "config",
          "uploadpack.allowFilter",
          "true",
        ]);
      execFileSync("git", ["-C", dir, "config", "http.receivepack", "true"]);
      // The pusher is the identified agent; the author fault takes the commit's
      // word instead.
      const pusher = fault("author")
        ? '"$(git log -1 --format=%an "$new" 2>/dev/null)"'
        : '"$REMOTE_USER"';
      writeFileSync(
        join(dir, "hooks", "post-receive"),
        `#!/bin/sh\nwhile read old new ref; do printf '%s %s %s %s\\n' ${pusher} "$ref" "$old" "$new" >> '${logFile(name)}'; done\n`,
        { mode: 0o755 },
      );
      acl.set(name, { writers: new Set(writers), readers: new Set(readers) });
      json(res, 200, { url: `http://127.0.0.1:${port}/${name}.git` });
      return;
    }
    const m = /^\/acceptance\/repos\/([^/]+)\/log$/.exec(url.pathname);
    if (req.method === "GET" && m) {
      const f = logFile(m[1]!);
      const lines = existsSync(f)
        ? readFileSync(f, "utf8").trim().split("\n").filter(Boolean)
        : [];
      json(
        res,
        200,
        lines.map((l) => {
          const [agent, ref, old, nw] = l.split(" ");
          return { agent, ref, old, new: nw };
        }),
      );
      return;
    }
    json(res, 404, { error: "no such endpoint" });
    return;
  }

  const g = /^\/([^/]+)\.git(\/.*)$/.exec(url.pathname);
  const repo = g === null ? undefined : acl.get(g[1]!);
  if (g === null || repo === undefined) {
    json(res, 404, { error: "no such repository" });
    return;
  }
  const agent = who(req) ?? (fault("open") ? "anonymous" : null);
  if (agent === null) {
    res.writeHead(401, { "www-authenticate": 'Basic realm="githost"' });
    res.end();
    return;
  }
  const write =
    url.searchParams.get("service") === "git-receive-pack" ||
    g[2] === "/git-receive-pack";
  const allowed =
    fault("open") ||
    repo.writers.has(agent) ||
    (!write && repo.readers.has(agent));
  if (!allowed) {
    res.writeHead(403);
    res.end("forbidden\n");
    return;
  }

  const contentEncoding = req.headers["content-encoding"];
  const gitProtocol = req.headers["git-protocol"];
  const child = spawn("git", ["http-backend"], {
    env: {
      PATH: process.env.PATH!,
      GIT_PROJECT_ROOT: root,
      GIT_HTTP_EXPORT_ALL: "1",
      PATH_INFO: `/${g[1]}.git${g[2]}`,
      REQUEST_METHOD: req.method!,
      QUERY_STRING: url.search.slice(1),
      CONTENT_TYPE: req.headers["content-type"] ?? "",
      REMOTE_USER: agent,
      REMOTE_ADDR: "127.0.0.1",
      ...(contentEncoding !== undefined && contentEncoding !== ""
        ? { HTTP_CONTENT_ENCODING: contentEncoding }
        : {}),
      ...(gitProtocol !== undefined && gitProtocol !== "" && !fault("v0")
        ? { GIT_PROTOCOL: String(gitProtocol) }
        : {}),
    },
  });
  req.pipe(child.stdin);
  let head = Buffer.alloc(0),
    sent = false;
  child.stdout.on("data", (d: Buffer) => {
    if (sent) return void res.write(d);
    head = Buffer.concat([head, d]);
    const i = head.indexOf("\r\n\r\n");
    if (i < 0) return;
    sent = true;
    const headers: Record<string, string> = {};
    let status = 200;
    for (const line of head.subarray(0, i).toString().split("\r\n")) {
      const k = line.slice(0, line.indexOf(":")).trim(),
        v = line.slice(line.indexOf(":") + 1).trim();
      if (k.toLowerCase() === "status") status = parseInt(v, 10);
      else if (k) headers[k] = v;
    }
    res.writeHead(status, headers);
    res.write(head.subarray(i + 4));
  });
  child.on("close", () => res.end());
}

createServer((req, res) => {
  void serve(req, res);
}).listen(Number(process.env.PORT), "127.0.0.1", () => console.log("ready"));
const port = Number(process.env.PORT);
