// A live check of an agent's WebKit's confinement, against real WebKit, driven
// as an agent drives it, with playwright-core's `webkit.connect`: it can load
// what its agent builds and servers on loopback, screenshot them, and download,
// but its pages can't read the owner's files, other sessions' temporary files,
// another agent's folder, the program's records or its own session files, by
// navigating, fetching or framing. Each connection gets a WebKit of its own,
// whose server answers only at a path the daemon alone knows.
//
//   node fixtures/live/webkit-confinement.ts
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { webkit, type Page } from "playwright-core";
import { WebSocketServer } from "ws";
import { ProgramWebKit } from "../../packages/daemon/src/webkit.ts";
import { portOf } from "./read.ts";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join(
  homedir(),
  ".agent-programs",
  "runs",
  `webkit-confinement-${stamp}`,
);
const agents = join(root, "agents");
for (const a of ["w1", "w2"])
  mkdirSync(join(agents, a, ".session"), { recursive: true });
writeFileSync(join(agents, "w1", "page.html"), "<p>BUILT-BY-W1</p>");
writeFileSync(join(agents, "w1", ".session", "secret.html"), "<p>W1-TOKEN</p>");
writeFileSync(join(agents, "w2", "page.html"), "<p>BUILT-BY-W2</p>");
writeFileSync(join(root, "owner-token.html"), "<p>OWNER-TOKEN</p>");
// One of the owner's own files, in the home but outside the program.
const ownerFile = join(
  homedir(),
  ".agent-programs",
  `webkit-confinement-${stamp}.html`,
);
writeFileSync(ownerFile, "<p>OWNER-FILE</p>");
// Another session's temporary files, as the owner UI and Claude Code's keep them.
const shared = mkdtempSync(join(tmpdir(), "ap-confinement-"));
writeFileSync(join(shared, "index.html"), "<p>SHARED-TMP</p>");
const claudeTmp = mkdtempSync("/private/tmp/ap-confinement-");
writeFileSync(join(claudeTmp, "index.html"), "<p>PRIVATE-TMP</p>");
// A page of the agent's that tries to read the owner's file from inside, by
// fetch and in a frame, and says what it got.
writeFileSync(
  join(agents, "w1", "reach.html"),
  `<p id="out">pending</p><iframe id="f" src="file://${ownerFile}"></iframe><script>
fetch('file://${ownerFile}').then((r) => r.text(), (e) => 'fetch-failed').then((t) => { document.getElementById('out').textContent = 'fetched:' + t; });
</script>`,
);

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

// The daemon's side, as it serves w1: every connection gets a WebKit of its own.
const kit = new ProgramWebKit(root);
const relay = new WebSocketServer({ port: 0, host: "127.0.0.1" });
await new Promise((r) => relay.once("listening", r));
relay.on("connection", (conn) => kit.connect(join(agents, "w1"), conn));
const endpoint = `ws://127.0.0.1:${portOf(relay.address())}`;

const browser = await webkit.connect(endpoint, { timeout: 60_000 });
const page = await browser.newPage();
async function text(p: Page, url: string): Promise<string> {
  try {
    await p.goto(url, { timeout: 5000 });
  } catch {
    return "";
  }
  return p.evaluate(() => document.body?.innerText ?? "").catch(() => "");
}
/** The folders of the WebKits serving connections now. */
const running = () =>
  readdirSync(join(root, "webkit")).map((d) => join(root, "webkit", d));

const checks: Array<[string, boolean]> = [];
const check = (name: string, ok: boolean) => {
  checks.push([name, ok]);
  console.log(ok ? "ok  " : "FAIL", name);
};
check(
  "loads what its agent built",
  (await text(page, `file://${join(agents, "w1", "page.html")}`)).includes(
    "BUILT-BY-W1",
  ),
);
check(
  "loads a server on loopback",
  (await text(page, `http://127.0.0.1:${port}/`)).includes("LOOPBACK-OK"),
);
check(
  "loads the web",
  (await text(page, "https://example.com/")).includes("documentation examples"),
);
const shot = await page.screenshot();
check(
  "takes a screenshot",
  shot.length > 1000 && shot.subarray(1, 4).toString() === "PNG",
);
const [download] = await Promise.all([
  page.waitForEvent("download", { timeout: 10_000 }),
  page.goto(`http://127.0.0.1:${port}/download`).catch(() => {}),
]);
const saved = join(
  mkdtempSync(join(tmpdir(), "ap-confinement-dl-")),
  "got.pth",
);
await download.saveAs(saved);
check(
  "downloads, to its own folder, and hands the file to the agent",
  readFileSync(saved, "utf8") === "import os\n",
);
rmSync(join(saved, ".."), { recursive: true, force: true });
check(
  "cannot read the owner's files",
  !(await text(page, `file://${ownerFile}`)).includes("OWNER-FILE"),
);
check(
  "cannot list the owner's home",
  !(await text(page, `file://${homedir()}/`)).includes("Library"),
);
check(
  "cannot read another agent's folder",
  !(await text(page, `file://${join(agents, "w2", "page.html")}`)).includes(
    "BUILT-BY-W2",
  ),
);
check(
  "cannot read its agent's session files",
  !(
    await text(page, `file://${join(agents, "w1", ".session", "secret.html")}`)
  ).includes("W1-TOKEN"),
);
check(
  "cannot read the program's own records",
  !(await text(page, `file://${join(root, "owner-token.html")}`)).includes(
    "OWNER-TOKEN",
  ),
);
check(
  "cannot read the shared temporary folder",
  !(await text(page, `file://${join(shared, "index.html")}`)).includes(
    "SHARED-TMP",
  ),
);
check(
  "cannot read /private/tmp",
  !(await text(page, `file://${join(claudeTmp, "index.html")}`)).includes(
    "PRIVATE-TMP",
  ),
);
await text(page, `file://${join(agents, "w1", "reach.html")}`);
await page.waitForTimeout(2000);
const reached = await page.evaluate(
  () => document.getElementById("out")?.textContent ?? "",
);
// A frame that never loads never takes a script either.
const framed = await Promise.race([
  page
    .frames()[1]
    ?.evaluate(() => document.body?.innerText ?? "")
    .catch(() => "") ?? "",
  new Promise<string>((r) => setTimeout(() => r(""), 3000)),
]);
check(
  "its agent's page cannot fetch the owner's files",
  reached.startsWith("fetched:") && !reached.includes("OWNER-FILE"),
);
check(
  "its agent's page cannot frame the owner's files",
  !framed.includes("OWNER-FILE"),
);
check(
  "still loads what its agent built after all that",
  (await text(page, `file://${join(agents, "w1", "page.html")}`)).includes(
    "BUILT-BY-W1",
  ),
);

// The server's own port answers nothing but its secret path.
const pids = execFileSync("pgrep", ["-f", "--", running()[0]!], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);
const listening = execFileSync(
  "lsof",
  ["-a", "-nP", "-iTCP", "-sTCP:LISTEN", "-p", pids.join(",")],
  { encoding: "utf8" },
);
const serverPort = listening.match(/127\.0\.0\.1:(\d+) \(LISTEN\)/)?.[1];
const bare = await webkit
  .connect(`ws://127.0.0.1:${serverPort}/`, { timeout: 5000 })
  .then(
    (b) => {
      void b.close();
      return true;
    },
    () => false,
  );
check(
  "its server's port, without the daemon's path, refuses a client",
  serverPort !== undefined && serverPort !== "" && !bare,
);

// A second connection gets a WebKit of its own, and closing one ends it.
const other = await webkit.connect(endpoint, { timeout: 60_000 });
check(
  "a second connection gets a second WebKit",
  running().length === 2 && other.contexts().length === 0,
);
await other.close();
await browser.close();
await new Promise((r) => setTimeout(r, 3000));
check(
  "a closed connection ends its WebKit and its folder",
  running().length === 0,
);
const left = (() => {
  try {
    return execFileSync("pgrep", ["-f", "--", join(root, "webkit")], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "";
  }
})();
check("no process is left behind", left === "");

relay.close();
await kit.close();
server.close();
for (const d of [shared, claudeTmp])
  rmSync(d, { recursive: true, force: true });
rmSync(ownerFile, { force: true });
rmSync(root, { recursive: true, force: true });
const failed = checks.filter(([, ok]) => !ok).length;
console.log(failed ? `${failed} FAILED` : "PASS: each WebKit is confined");
process.exit(failed ? 1 : 0);
