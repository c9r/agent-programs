// The capstone: githost, on Cloudflare. Creates the
// program's repositories (the program repository, with the charter and the
// owner's notes, and an empty `githost`) and says what its agents may reach to
// build Rust, WebAssembly and Workers locally.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  Workspace,
  createRepository,
  foundProgram,
  type Reach,
} from "../../../packages/daemon/src/index.ts";

const HERE = new URL(".", import.meta.url).pathname;

export const GITHOST = join(homedir(), ".agent-programs", "githost");

/** The owner's cf logins. Whoever opens them can replace any Worker on the owner's account. */
const CLOUDFLARE = join(homedir(), "Library", "Preferences", "cloudflare");

/**
 * Rust with its wasm32 target, and caches of the program's own, beyond what
 * every program reaches: the package registries, GitHub, loopback servers for
 * `wrangler dev`, and the web. The owner's home stays unreadable, and with it
 * every credential in it.
 */
export function githostReach(root: string): Reach {
  return {
    readable: [join(homedir(), ".rustup"), join(homedir(), ".cargo", "bin")],
    writable: [join(root, "cache"), join(homedir(), ".docker")],
    env: {
      CARGO_HOME: join(root, "cache", "cargo"),
      RUSTUP_HOME: join(homedir(), ".rustup"),
      // pnpm 12 reads its settings from pnpm_config_*, not npm_config_*. Without
      // this every agent falls back to a store of its own beside its clone.
      pnpm_config_store_dir: join(root, "cache", "pnpm-store"),
      npm_config_cache: join(root, "cache", "npm"),
      XDG_CACHE_HOME: join(root, "cache", "xdg"),
      WRANGLER_SEND_METRICS: "false",
      // Playwright's browsers, WebKit included, shared by every agent.
      PLAYWRIGHT_BROWSERS_PATH: join(root, "cache", "ms-playwright"),
      // githost's shared binary cache: an engine and runner built for a commit
      // by one agent, fetched by the next instead of rebuilt (githost ef7fca4f).
      GITHOST_BIN_CACHE: join(root, "cache", "githost-bin"),
      // The owner's cf login for githost.ai's account, shared by the owner's
      // choice: in early development every agent deploys and manages it.
      CLOUDFLARE_AUTH_PROFILE: "githost",
    },
    // The owner's cf and gh logins and githost's secrets, shared with every
    // agent: in early development no agent should be slowed by a missing key,
    // none of them is a production key yet, and all are rotated before launch.
    config: {
      cloudflare: CLOUDFLARE,
      gh: join(homedir(), ".config", "gh"),
      // githost's own secrets folder: OAuth apps, and keys for tests.
      githost: join(homedir(), ".config", "githost"),
    },
    // githost.ai's production keys, for the agent that deploys it.
    agentConfig: {
      "sh-cfdeploy": {
        "githost-prod": join(homedir(), ".config", "githost-prod"),
      },
      // A Cloudflare token limited to deploying githost.ai's account and
      // zone, in `githost-cf-deploy/token`, for the agent that deploys it.
      "live-ops": {
        "githost-cf-deploy": join(homedir(), ".config", "githost-cf-deploy"),
      },
      // A read-only analytics and logs token, in `githost-cf-observe/token`,
      // for the agents that watch githost.ai.
      "outside-watch": {
        "githost-cf-observe": join(homedir(), ".config", "githost-cf-observe"),
      },
      "sh-sysdog": {
        "githost-cf-observe": join(homedir(), ".config", "githost-cf-observe"),
      },
    },
    // The lead works with the owner on what it can only judge by looking, and
    // no browser starts inside the sandbox.
    unsandboxed: ["lead"],
    // Docker, for building githost's engine and runner images to deploy
    // (the owner's choice, December 14): its socket, and its folder for the
    // CLI's plugins, contexts and build cache.
    sockets: [join(homedir(), ".docker", "run", "docker.sock")],
    // Where Playwright downloads its browsers, when its version moves.
    domains: [
      "cdn.playwright.dev",
      "playwright.download.prss.microsoft.com",
      // Cloudflare's API, its sign-in (a refreshed token), and its container registry.
      "api.cloudflare.com",
      "dash.cloudflare.com",
      "registry.cloudflare.com",
      // Docker Hub's base images and Debian's packages, for image builds.
      "registry-1.docker.io",
      "auth.docker.io",
      "production.cloudflare.docker.com",
      "deb.debian.org",
      // githost.ai itself, which its agents deploy, migrate and check.
      "githost.ai",
      "*.githost.ai",
      // Tests the agents put up on the owner's Cloudflare account, which have
      // no name of githost's own.
      "*.githostllc.workers.dev",
      // githost.ai's own R2 endpoint, which its deploy checks upload to
      // directly, the way githost.ai's clients do: the one account's host,
      // not every Cloudflare account's.
      "cf67e82c0fcfe4c2db31091e510fa2fb.r2.cloudflarestorage.com",
      // GitHub's API, for gh.
      "api.github.com",
      "uploads.github.com",
      // What GitHub documents, which githost's behavior is measured against.
      "docs.github.com",
      // Where GitHub serves a job's log from: numbered stores with no published
      // count, so all of Azure storage. The owner is content with an open network.
      "*.blob.core.windows.net",
      // And the logs of runs that passed.
      "results-receiver.actions.githubusercontent.com",
    ],
    web: true,
    // VizMode, the owner's connector for narrated, animated scenes, so an
    // agent can draw the owner a visual explainer of what it's building.
    connectors: ["VizMode"],
    // Cloudflare's documentation search: public, read-only, no credential.
    mcp: { "cloudflare-docs": { url: "https://docs.mcp.cloudflare.com/mcp" } },
    ...home(root),
  };
}

/**
 * What the program needs from outside every agent's reach to live on
 * githost.ai: selfhost's enrollment tools, read before they were put here,
 * and the plugin of the release githost.ai runs. The file `live` beside them
 * says the record has moved there (`home`).
 */
const GITHOST_AI = join(homedir(), ".agent-programs", "githost", "githost.ai");

/**
 * The owner's token that makes agents' accounts on githost.ai, limited to the
 * record. Here, and not with githost's other secrets, because every agent
 * reads those.
 */
const ENROLL_TOKEN = join(GITHOST, "keys", "githost.ai-enroll.env");

/**
 * The owner's full githost.ai token, for what enrollment's can't reach, such as
 * githost's code. With the keys, outside every agent's reach.
 */
const OWNER_TOKEN = join(GITHOST, "keys", "githost.ai-plan.env");

/** githost.ai's MCP endpoint, on its main host since githost a795c011a. */
const GITHOST_AI_MCP = "https://githost.ai/mcp";

/**
 * The program's githost: githost.ai with the record on it, githost.ai while the
 * repositories stay here, or the dogfood. Each switch is a file beside
 * githost.ai's tools, so going back is deleting it and restarting.
 */
function home(root: string): Pick<Reach, "githost"> {
  if (existsSync(join(GITHOST_AI, "live"))) return githostAi(root);
  if (existsSync(join(GITHOST_AI, "joined"))) return joinedHere(root);
  return dogfood();
}

/**
 * Agents that run here and work from the daemon's repositories, with their own
 * accounts on githost.ai, where their statuses, spend and messages go. The file
 * `joined` says who: `all`, or `leads`, since every agent that listens there
 * costs githost.ai something for as long as it runs.
 */
function joinedHere(root: string): Pick<Reach, "githost"> {
  const { githost } = githostAi(root);
  if (githost === undefined) return {};
  const who = readFileSync(join(GITHOST_AI, "joined"), "utf8").trim();
  return {
    githost: {
      mcp: githost.mcp,
      plugin: githost.plugin,
      ...(githost.enroll === undefined ? {} : { enroll: githost.enroll }),
      joins: (_name, lead) => who === "all" || (who === "leads" && lead),
      // Enrollment writes this file last, and the dogfood's never does.
      ours: (agentRoot) => {
        try {
          return /^GITHOST_URL=https:\/\/githost\.ai$/m.test(
            readFileSync(join(agentRoot, ".githost", "githost.env"), "utf8"),
          );
        } catch {
          return false;
        }
      },
    },
  };
}

/** githost.ai, where the program's record lives and every agent has an account. */
function githostAi(root: string): Pick<Reach, "githost"> {
  return {
    githost: {
      mcp: GITHOST_AI_MCP,
      plugin: join(GITHOST_AI, "plugin"),
      record: () => "https://githost.ai/githost/program.git",
      // githost's code, once it has moved: the switch is a file, so moving
      // back is deleting it and restarting.
      home: (repo) =>
        repo === "githost" && existsSync(join(GITHOST_AI, "code-live"))
          ? "https://githost.ai/githost/githost.git"
          : null,
      // As the owner, whose token makes agents' accounts, outside any sandbox.
      enroll: (name) => {
        execFileSync(
          process.execPath,
          [
            join(GITHOST_AI, "tools", "record-move", "record-enroll.ts"),
            join(root, "agents"),
            name,
          ],
          {
            stdio: "pipe",
            timeout: 60_000,
            env: {
              ...process.env,
              ENROLL_TOKEN_FILE: ENROLL_TOKEN,
              GITHOST_AI_MCP_URL: GITHOST_AI_MCP,
            },
          },
        );
        // githost's code too, once it lives there: enrollment's token
        // reaches only the record, so the owner's own token adds it.
        if (existsSync(join(GITHOST_AI, "code-live")))
          execFileSync(process.execPath, [join(HERE, "code-access.ts"), name], {
            stdio: "pipe",
            timeout: 60_000,
            env: { ...process.env, GITHOST_AI_OWNER_TOKEN_FILE: OWNER_TOKEN },
          });
      },
    },
  };
}

/**
 * The owner's own githost (selfhost's dogfood), which agents join one by one
 * as the program gives them tokens: its MCP endpoint, and githost's plugin
 * from the release it runs, which the owner checked out at a verified commit
 * outside every agent's reach. None until the owner runs it.
 */
function dogfood(): Pick<Reach, "githost"> {
  const root =
    process.env.GITHOST_DOGFOOD ?? join(homedir(), "githost-dogfood");
  const plugin = join(root, "release", "plugins", "githost");
  if (!existsSync(join(plugin, ".claude-plugin", "plugin.json"))) return {};
  let port = "7800";
  try {
    port =
      readFileSync(join(root, "dogfood.env"), "utf8").match(
        /^PORT=(\d+)$/m,
      )?.[1] ?? port;
  } catch {
    // No settings yet: the dogfood's default port.
  }
  // localhost, as the dogfood serves it: githost refuses another host name.
  const env = () => {
    try {
      return readFileSync(join(root, "dogfood.env"), "utf8");
    } catch {
      return "";
    }
  };
  return {
    githost: {
      mcp: `http://localhost:${port}/mcp`,
      plugin,
      // The dogfood is the program's primary copy once its mirror runs out.
      record: () =>
        /^MIRROR=out$/m.test(env())
          ? `http://127.0.0.1:${port}/githost/program.git`
          : null,
      // The dogfood's own enrollment, run as the owner, outside any sandbox.
      enroll: (name, lead) => {
        execFileSync(
          process.execPath,
          [
            join(root, "tools", "dogfood-enroll.ts"),
            name,
            ...(lead ? ["--maintainer"] : []),
          ],
          { stdio: "pipe", timeout: 60_000 },
        );
      },
    },
  };
}

export function createGithost(root: string): Workspace {
  const ws = new Workspace(root, githostReach(root));
  for (const d of [
    "cargo",
    "pnpm-store",
    "npm",
    "xdg",
    "ms-playwright",
    "githost-bin",
  ])
    mkdirSync(join(root, "cache", d), { recursive: true });
  // The owner's notes, and a CLAUDE.md that says where the host is.
  foundProgram(
    ws,
    readFileSync(join(HERE, "program", "CHARTER.md"), "utf8"),
    (dir) => cpSync(join(HERE, "program"), dir, { recursive: true }),
  );
  createRepository(
    join(ws.repos, "githost.git"),
    (dir) => cpSync(join(HERE, "githost"), dir, { recursive: true }),
    "githost: empty",
  );
  return ws;
}
