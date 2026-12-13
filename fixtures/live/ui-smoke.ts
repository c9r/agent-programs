// A smoke test of the owner's way in, with no model calls: a daemon on a fresh
// fixture, its one-time login link opened in a real browser, the home view
// offering to start the program lead, the API refusing a request without the
// token and a change from another origin, the used link refusing a second use,
// and a login link refusing to send the browser anywhere else.
//
//   node fixtures/live/ui-smoke.ts [screenshot.png]
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const root = mkdtempSync(join(tmpdir(), "ap-ui-"));
createFixture(root);
const d = await startDaemon({ root });
d.daemon.createProgram(FIXTURE_SETTINGS);
const browser = await puppeteer.launch({
  executablePath:
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  defaultViewport: { width: 1440, height: 900 },
});
const checks: Record<string, boolean> = {};
try {
  const link = d.loginUrl();
  const page = await browser.newPage();
  await page.goto(link, { waitUntil: "networkidle2" }).catch(() => {});
  await new Promise((r) => setTimeout(r, 1500));
  const text = await page.evaluate(() => document.body.innerText);
  checks.loggedInToHome = new URL(page.url()).pathname === "/";
  checks.showsProgram = text.includes(FIXTURE_SETTINGS.name);
  checks.offersStart = text.includes("Start the program lead");
  const shotPath = process.argv[2];
  if (shotPath !== undefined && shotPath !== "")
    await page.screenshot({ path: shotPath });
  const stranger = await browser.createBrowserContext();
  const other = await stranger.newPage();
  checks.apiRefusesWithoutToken =
    (await other.goto(`${d.ownerUrl}/api/state`))!.status() === 401;
  checks.linkWorksOnce = (await other.goto(link))!.status() === 403;
  // A page on another origin holding the token still can't make a change.
  const crossOrigin = await fetch(`${d.ownerUrl}/api/lead/say`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${d.ownerToken}`,
      origin: "http://127.0.0.1:1",
      "content-type": "application/json",
    },
    body: JSON.stringify({ text: "hi" }),
  });
  checks.refusesCrossOriginChange = crossOrigin.status === 403;
  const elsewhere = await other.goto(
    `${d.ownerUrl}/login/${d.loginUrl().split("/login/")[1]}?next=//example.com/`,
  );
  checks.loginStaysOnOrigin =
    new URL(elsewhere!.url()).host === new URL(d.ownerUrl).host &&
    new URL(other.url()).host === new URL(d.ownerUrl).host;
} finally {
  await browser.close();
  await d.close();
  rmSync(root, { recursive: true, force: true });
}
console.log(checks);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
