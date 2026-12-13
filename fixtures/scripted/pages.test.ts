// The owner's pages, rendered by the daemon: every view at its path for the
// owner, how to sign in for anyone else and nothing of the program, the live
// stream for the owner alone, and no change from another origin. Needs the UI
// built (`pnpm build`), since the daemon renders the built pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startDaemon } from "../../packages/daemon/src/index.ts";
import { FIXTURE_SETTINGS, createFixture } from "../setup.ts";

const built = existsSync(
  new URL("../../packages/ui/dist/server/entry.mjs", import.meta.url),
);

void test(
  "the daemon renders each page for the owner and only for the owner",
  { skip: built ? false : "the UI is not built; run pnpm build" },
  async () => {
    const root = mkdtempSync(join(tmpdir(), "ap-pages-"));
    try {
      createFixture(root);
      const d = await startDaemon({ root, scripts: () => async () => {} });
      try {
        d.daemon.createProgram(FIXTURE_SETTINGS);
        const owner = { authorization: `Bearer ${d.ownerToken}` };
        const page = async (
          path: string,
          headers: Record<string, string> = owner,
        ) => {
          const r = await fetch(`${d.ownerUrl}${path}`, { headers });
          return {
            status: r.status,
            type: r.headers.get("content-type") ?? "",
            cache: r.headers.get("cache-control"),
            text: await r.text(),
          };
        };

        const home = await page("/");
        assert.equal(home.status, 200);
        assert.match(home.text, /data-access="owner"/);
        assert.ok(
          home.text.includes(FIXTURE_SETTINGS.name),
          "home names the program",
        );
        assert.ok(
          home.text.includes("Start the program lead"),
          "with no lead, home offers to start one",
        );
        assert.equal(home.cache, "no-store");

        const views: Array<[string, string]> = [
          ["/org", "Org chart"],
          ["/repo", "Repository"],
          ["/messages", "Messages"],
          ["/lead", "Program lead"],
          ["/settings/program", "Settings"],
        ];
        for (const [path, title] of views) {
          const p = await page(path);
          assert.equal(p.status, 200, path);
          assert.match(
            p.text,
            new RegExp(`class="viewbar__title">${title}<`),
            `${path} renders ${title}`,
          );
          if (!path.startsWith("/settings"))
            assert.match(
              p.text,
              new RegExp(`href="${path}"[^>]*aria-current="page"`),
              `${path} is marked in the navigation`,
            );
        }

        const stranger = await page("/org", {});
        assert.equal(stranger.status, 200);
        assert.match(stranger.text, /data-access="signed-out"/);
        assert.ok(
          stranger.text.includes("pnpm ui"),
          "a stranger is told how to sign in",
        );
        assert.ok(
          !stranger.text.includes(FIXTURE_SETTINGS.name),
          "and shown nothing of the program",
        );
        // The design library shows the system with made-up data, so it renders
        // for anyone and shows nothing of the program.
        const library = await page("/library", {});
        assert.equal(library.status, 200);
        assert.match(library.text, /class="viewbar__title">Design library</);
        assert.ok(
          !library.text.includes(FIXTURE_SETTINGS.name),
          "the library shows nothing of the program",
        );
        const stale = await page("/", { authorization: "Bearer apo_stale" });
        assert.match(stale.text, /data-access="refused"/);

        assert.equal(
          (await page("/live", {})).status,
          401,
          "the live stream is the owner’s",
        );
        const sw = await page("/sw.js", {});
        assert.equal(sw.status, 200);
        assert.match(sw.type, /javascript/);

        const elsewhere = await fetch(`${d.ownerUrl}/`, {
          method: "POST",
          headers: { ...owner, origin: "http://127.0.0.1:1" },
        });
        assert.equal(elsewhere.status, 403, "no change from another origin");

        // The islands' acts, as Astro actions run by the daemon.
        const act = (
          name: string,
          body: unknown,
          headers: Record<string, string> = owner,
        ) =>
          fetch(`${d.ownerUrl}/_actions/${name}`, {
            method: "POST",
            headers: {
              ...headers,
              origin: d.ownerUrl,
              "content-type": "application/json",
              accept: "application/json",
            },
            body: JSON.stringify(body),
          });
        assert.equal(
          (await act("approve", { project: "nothing" }, {})).status,
          401,
          "only the owner acts",
        );
        const refusal = await act("approve", { project: "nothing" });
        assert.equal(refusal.status, 409, "a refusal comes back as one");
        assert.match(await refusal.text(), /nothing/, "with its reason");
        const settings = await act("changeSettings", { budget: 25 });
        assert.equal(settings.status, 200, await settings.clone().text());
        assert.equal(
          d.daemon.state.settings?.budget,
          25,
          "the owner changed the budget through an action",
        );
      } finally {
        await d.close();
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
