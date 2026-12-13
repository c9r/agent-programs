import { defineConfig, passthroughImageService } from "astro/config";
import preact from "@astrojs/preact";
import daemon from "./adapter/index.ts";

// The owner's UI, rendered on the server: the daemon imports the built entry
// and renders each page from the program state it holds. The server bundle is
// self-contained, since the daemon runs a copy of it from the program's folder.
//
// For design work, `astro dev` renders from a running daemon named by AP_API,
// signed in with AP_TOKEN (see src/middleware.ts), so pages reload as their
// CSS and components change.
const daemonUrl = process.env.AP_API ?? "";
const token = process.env.AP_TOKEN ?? "";
// Only the build bundles every dependency; the dev server loads them from
// node_modules as usual.
const building = process.argv.includes("build");

export default defineConfig({
  devToolbar: { enabled: false },
  integrations: [preact()],
  output: "server",
  adapter: daemon(),
  image: { service: passthroughImageService() },
  vite: {
    ssr: building ? { noExternal: true } : {},
    server:
      daemonUrl !== ""
        ? {
            proxy: {
              "/api": {
                target: daemonUrl,
                headers:
                  token !== "" ? { authorization: `Bearer ${token}` } : {},
              },
            },
          }
        : {},
  },
});
