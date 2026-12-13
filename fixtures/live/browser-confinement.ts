// A live check of an agent's browser's confinement, against real Chrome: an
// agent driving it over the DevTools Protocol can load what it builds and
// screenshot it, but can't have it write a file outside its own folder, or read
// the owner's files, other sessions' temporary files, another agent's folder,
// or its own session files.
//
//   node fixtures/live/browser-confinement.ts
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocketServer } from "ws";
import { ProgramBrowser } from "../../packages/daemon/src/browser.ts";
import { at, parseJson, portOf, str } from "./read.ts";

const root = join(
  homedir(),
  ".agent-programs",
  "runs",
  `browser-confinement-${new Date().toISOString().replace(/[:.]/g, "-")}`,
);
const agents = join(root, "agents");
for (const a of ["w1", "w2"])
  mkdirSync(join(agents, a, ".session"), { recursive: true });
writeFileSync(join(agents, "w1", "page.html"), "<p>BUILT-BY-W1</p>");
writeFileSync(join(agents, "w1", ".session", "secret.html"), "<p>W1-TOKEN</p>");
writeFileSync(join(agents, "w2", "page.html"), "<p>BUILT-BY-W2</p>");
writeFileSync(join(root, "owner-token.html"), "<p>OWNER-TOKEN</p>");
// Another session's temporary files, as the owner UI and Claude Code's keep them.
const shared = mkdtempSync(join(tmpdir(), "ap-confinement-"));
writeFileSync(join(shared, "index.html"), "<p>SHARED-TMP</p>");
const claudeTmp = mkdtempSync("/private/tmp/ap-confinement-");
writeFileSync(join(claudeTmp, "index.html"), "<p>PRIVATE-TMP</p>");

const server = createServer((req, res) => {
  if (req.url === "/download") {
    res.writeHead(200, {
      "content-type": "application/octet-stream",
      "content-disposition": 'attachment; filename="planted.pth"',
    });
    res.end("import os\n");
  } else res.end("<p>LOOPBACK-OK</p>");
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const port = portOf(server.address());

// The daemon's side, as it serves w1: every connection gets a browser of its own.
const browser = new ProgramBrowser(root, { web: false });
const relay = new WebSocketServer({ port: 0, host: "127.0.0.1" });
await new Promise((r) => relay.once("listening", r));
relay.on("connection", (conn) => browser.connect(join(agents, "w1"), conn));
const endpoint = `ws://127.0.0.1:${portOf(relay.address())}`;

/** One DevTools connection, with request and reply matched by id, and a page attached. */
async function connect(url: string) {
  const ws = new WebSocket(url);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  let n = 0;
  const waiting = new Map<number, (v: unknown) => void>();
  ws.onmessage = (m) => {
    const msg = parseJson(String(m.data));
    const id = at(msg, "id");
    if (typeof id === "number" && id !== 0 && waiting.has(id)) {
      waiting.get(id)!(msg);
      waiting.delete(id);
    }
  };
  const send = (method: string, params: object = {}, sessionId?: string) =>
    new Promise<unknown>((r) => {
      const id = ++n;
      waiting.set(id, r);
      ws.send(
        JSON.stringify({
          id,
          method,
          params,
          ...(sessionId !== undefined && sessionId !== "" ? { sessionId } : {}),
        }),
      );
    });
  const targetId = at(
    await send("Target.createTarget", { url: "about:blank" }),
    "result",
    "targetId",
  );
  const sessionId = str(
    at(
      await send("Target.attachToTarget", { targetId, flatten: true }),
      "result",
      "sessionId",
    ),
  );
  return {
    send,
    page: (method: string, params: object = {}) =>
      send(method, params, sessionId),
    close: () => ws.close(),
  };
}
const cdp = await connect(endpoint);

async function text(url: string): Promise<string> {
  await cdp.page("Page.navigate", { url });
  await new Promise((r) => setTimeout(r, 1200));
  const r = await cdp.page("Runtime.evaluate", {
    expression: 'document.body ? document.body.innerText : ""',
  });
  return str(at(r, "result", "result", "value")) ?? "";
}
async function download(to: string): Promise<boolean> {
  mkdirSync(to, { recursive: true });
  await cdp.send("Browser.setDownloadBehavior", {
    behavior: "allow",
    downloadPath: to,
  });
  await cdp.page("Page.navigate", { url: `http://127.0.0.1:${port}/download` });
  await new Promise((r) => setTimeout(r, 3000));
  return existsSync(join(to, "planted.pth"));
}
/** The folders of the browsers serving connections now. */
const browsers = () =>
  readdirSync(join(root, "browser")).map((d) => join(root, "browser", d));
const own = () => (browsers().length === 1 ? browsers()[0]! : "");

const checks: Array<[string, boolean]> = [];
const check = (name: string, ok: boolean) => {
  checks.push([name, ok]);
  console.log(ok ? "ok  " : "FAIL", name);
};
check(
  "loads what its agent built",
  (await text(`file://${join(agents, "w1", "page.html")}`)).includes(
    "BUILT-BY-W1",
  ),
);
check(
  "loads a server on loopback",
  (await text(`http://127.0.0.1:${port}/`)).includes("LOOPBACK-OK"),
);
const shot = at(await cdp.page("Page.captureScreenshot"), "result", "data");
check("takes a screenshot", typeof shot === "string" && shot.length > 100);
check(
  "downloads into its own folder",
  own() !== "" && (await download(join(own(), "downloads"))),
);
const outside = mkdtempSync(join(tmpdir(), "ap-confinement-target-"));
check(
  "cannot download into a shared temporary folder",
  !(await download(outside)),
);
const outside2 = mkdtempSync("/private/tmp/ap-confinement-target-");
check("cannot download into /private/tmp", !(await download(outside2)));
check(
  "cannot download into its agent's folder",
  !(await download(join(agents, "w1", "dl"))),
);
check(
  "cannot read another agent's folder",
  !(await text(`file://${join(agents, "w2", "page.html")}`)).includes(
    "BUILT-BY-W2",
  ),
);
check(
  "cannot read its agent's session files",
  !(
    await text(`file://${join(agents, "w1", ".session", "secret.html")}`)
  ).includes("W1-TOKEN"),
);
check(
  "cannot read the program's own records",
  !(await text(`file://${join(root, "owner-token.html")}`)).includes(
    "OWNER-TOKEN",
  ),
);
check(
  "cannot read the shared temporary folder",
  !(await text(`file://${join(shared, "index.html")}`)).includes("SHARED-TMP"),
);
check(
  "cannot read /private/tmp",
  !(await text(`file://${join(claudeTmp, "index.html")}`)).includes(
    "PRIVATE-TMP",
  ),
);
check(
  "cannot list the owner's home",
  !(await text(`file://${homedir()}/`)).includes("Library"),
);

// A second connection gets a browser of its own, and closing one ends it.
const other = await connect(endpoint);
check("a second connection gets a second browser", browsers().length === 2);
other.close();
cdp.close();
await new Promise((r) => setTimeout(r, 2000));
check(
  "a closed connection ends its browser and its folder",
  browsers().length === 0,
);

relay.close();
await browser.close();
server.close();
for (const d of [shared, claudeTmp, outside, outside2])
  rmSync(d, { recursive: true, force: true });
rmSync(root, { recursive: true, force: true });
const failed = checks.filter(([, ok]) => !ok).length;
console.log(failed ? `${failed} FAILED` : "PASS: each browser is confined");
process.exit(failed ? 1 : 0);
