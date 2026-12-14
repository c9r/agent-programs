# How VizMode deploys, and keeps config and secrets out of its public repo

VizMode is a public repository deployed to Cloudflare as three Workers:
- an auth Worker, the OAuth issuer, with sign-in through Google and GitHub;
- an MCP Worker, which holds the Durable Objects, R2, D1 and a Worker Loader;
- an Astro site.

This is how it is done, as a reference point, not a recipe.

## Deploying

- **One script deploys everything, by hand, from the maintainer's machine:** `pnpm --filter @vizmode/mcp deploy:production` (`--dry-run` to rehearse; `--yes` to skip its prompt). CI never deploys and holds no Cloudflare credentials.
- **The deploy is gated on CI.** A real deploy refuses unless:
  - the tree is clean;
  - HEAD is pushed;
  - the fast CI workflow passed that exact commit. It waits while that run is in progress.

  `--skip-ci=<reason>` overrides the gate and prints the reason. The gate reads the run's state through the GitHub API.
- **Order matters:** auth first, since the MCP Worker's service binding names it, then MCP, then the site, whose bindings name both.
- **Two environments only:** the top level of each `wrangler.jsonc` is local development, and `env.production` is production. There is no staging; integration tests run the real Workers locally under `wrangler dev`/Miniflare.
- **Production config is checked in code before every deploy, and the same checks run as a unit test.** They catch the mistakes that review alone misses:
  - a binding added at the top level and forgotten in `env.production`, which wrangler doesn't inherit;
  - two Workers disagreeing about each other's origins;
  - an `http://` origin, a `workers.dev` address, or a resource id slipping into the config;
  - a route pattern that misses a query string (patterns match the query too, so each path that takes one ends in `*`);
  - a dev-only sign-in path reachable in production.

  A unit test in CI therefore fails before a deploy would.
- **Read-only preflight against the account.** If wrangler is logged in, both modes check:
  - that every required secret is set;
  - that the KV namespace and R2 bucket exist, and that R2 is enabled at all;
  - that the DNS records the routes need exist.

  A deploy refuses to start while any of these is missing.
- **After a deploy:**
  - a smoke test hits production's endpoints (`node packages/mcp/scripts/smoke.ts`), and a nightly CI job runs it again;
  - a maintainer command checks that the D1 read model matches its Durable Object writer.
- **The site is built for production into a temporary folder,** never the checkout's `dist/`, which local dev and tests serve. The deploy then checks that the checkout's builds are unchanged.

## Configuration and binding IDs

- **Committed configs name bindings, never ids:** for example `{ "binding": "OAUTH_KV" }` with no `id`, and `{ "binding": "media", "bucket_name": "<bucket name>" }`, a D1 database by `database_name` only, and no `account_id`. Wrangler resolves the account from its login.
- **Wrangler writes the ids of resources it creates back into the config it deployed from.** So the script copies each `wrangler.jsonc` to `wrangler.deploy.jsonc` beside it and deploys from the copy. Git ignores that file (`wrangler.deploy.jsonc` in `.gitignore`).
- **Later deploys need no ids:** a deployed Worker keeps the resources it is bound to, and buckets and databases are found by name.
- **A half-failed first deploy:** if it created the KV namespace and then failed, the script finds the namespace by the title wrangler gave it and writes that id into the ignored copy, so a retry doesn't make a second one.
- **Rate-limit `namespace_id`s** are small numbers the config chooses itself, not account resources, so they are committed.
- **No Worker has a `workers.dev` address or preview URLs** (`workers_dev: false`, `preview_urls: false`), so each has exactly one origin, the one its vars and tokens name.

## Secrets

- **On the maintainer's machine:** a folder outside the repository, mode 700, with every file 600. It holds one env file per Worker per environment (dev and prod), the OAuth clients' downloaded JSON, the site's build key, and the maintainer's review token. A README in the folder says what each file is and what reads it. Nothing reads the folder automatically, except the deploy script, which reads only the site's build key.
- **To Cloudflare:** `wrangler secret put <NAME> --env production`, run in each Worker's package. A small shell script in the secrets folder sets them all from the prod env files without printing any. Secrets never go through `vars`.
- **`secrets.required` in each config's `env.production`** lists what the Worker needs, so a deploy fails while one is unset. Optional secrets (billing's) are deliberately *not* required, so production deploys with billing off until they exist, and a production check enforces that.
- **Local dev:**
  - `wrangler dev` reads `.dev.vars` in each package, which git ignores (`.dev.vars`, `.dev.vars.*`; only `.dev.vars.example` is committed, naming each secret with a comment on how to make it).
  - The dev script writes a `.dev.vars` with freshly generated random keys if there is none, so a new contributor runs without any provider set up; sign-in falls back to a local stand-in provider.
- **Build-time secret:** the Astro site's server-island key (`ASTRO_KEY`) must stay the same across deploys. The deploy script reads it from the environment or from the secrets folder. It is never a Worker secret.
- **Production keys are new ones,** never the dev keys.
- **Third-party API keys** (TTS, model API) are read on the server only and never sent to a browser.
- **Tests:**
  - Every server a test starts has its keys stripped.
  - A network guard fails the run if anything reaches another computer.
  - Fake test credentials are built at run time, never written in a real key's shape. GitHub push protection refuses a push containing something that looks like a live key, and scanners can't tell a fake from a real one.

## The first setup, in order

1. **Account:**
   - Workers Paid, which the Worker Loader needs;
   - R2 enabled in the dashboard (no bucket can be made until it is);
   - the zone added to Cloudflare.
2. **DNS for routes:** proxied `AAAA` records to `100::` (Cloudflare's address for "no origin") on the apex and `www`, which routes need and do not create. A host served by a **custom domain** needs nothing, and must have no record already: the custom domain makes its own record and certificate (allow a few minutes).
3. **OAuth apps** (below).
4. **Secrets:** generate the Worker's own keys with `openssl rand -base64 32`, then `wrangler secret put <NAME> --env production` for each, in each package. Before the first deploy the Worker doesn't exist, so the first `secret put` offers to create an empty Worker that answers nothing; say yes.
5. **The site's build key:** `astro create-key`, kept in the secrets folder.
6. **Deploy:** `deploy:production --dry-run`, read what it says it will create, then `deploy:production`. The first deploy creates:
   - the Workers;
   - the KV namespace;
   - the R2 bucket, unless one by that name exists;
   - the Durable Object namespaces, on SQLite, by migration `v1`;
   - the routes;
   - the custom domain.
7. **Check:** run the smoke test; connect a client.

## Sign-in with Google and GitHub

- **Google:** in Google Cloud, APIs & Services:
  - Configure the OAuth consent screen, with scopes `openid`, `email` and `profile`, all non-sensitive.
  - Create an OAuth client of type **Web application**, with the redirect URI `https://<apex>/signin/google/callback`.
  - Use separate clients for dev (`http://localhost:<auth port>/signin/google/callback`) and prod.
  - The consent screen registers the privacy and terms URLs, so those pages must always be served. Here the site serves them, and a production check keeps the auth Worker's routes off them.
- **GitHub:** Settings, Developer settings, OAuth Apps. Set the homepage to `https://<apex>` and the callback to `https://<apex>/signin/github/callback`. An OAuth app has **one** callback URL, so local dev needs a second app.
- **Where they live:**
  - Client id and secret are Worker secrets (`GOOGLE_CLIENT_ID`/`_SECRET`, `GITHUB_CLIENT_ID`/`_SECRET`), in the prod and dev env files of the secrets folder.
  - The downloaded Google JSON is kept beside them.
  - Nothing about them is committed.
- **Routing:** the auth Worker shares the apex with the site. The site takes the apex as a **custom domain**, and the auth Worker takes only its own paths by **routes** (`/authorize*`, `/oauth/*`, `/signin*`, `/signout*`, `/.well-known/oauth-authorization-server*`), since a route outranks a custom domain on the same host. `www` is routed to the auth Worker, which redirects it to the apex. Keeping that redirect in a Worker keeps it in config and tested, with nothing set by hand in the dashboard.
- **What tripped it up:**
  - route patterns match the query string;
  - GitHub's single callback;
  - the empty Worker the first `secret put` creates;
  - remembering that `env.production` inherits no bindings.

## What to watch, and what it would do differently

- **Nothing account-specific in a committed file.** Deploying from an ignored copy is the one trick that makes wrangler's write-back harmless. A production check that refuses ids in config makes a slip fail before it merges.
- **Check `git log -p` before the first push** of a new repo for `.dev.vars`, `.env`, `wrangler.deploy.jsonc`, downloaded OAuth JSON, and `.wrangler/` state. Ignore them before they exist, not after.
- **Keep secrets in a password manager** rather than a folder of files. The folder was meant as a stopgap and still is one.
- **Write the setup down as you do it,** in each Worker's README (routes, DNS, OAuth, secrets), and test what can be tested (routes, origins, required secrets). The dashboard settings that can't live in config (Workers Paid, enabling R2, DNS records) are the ones that get forgotten. The preflight reads them, so a deploy says what is missing rather than failing halfway.
- **Rotating the auth keys** signs out sign-ins in progress and forgets remembered consents, but revokes no issued tokens. Know that before rotating.
