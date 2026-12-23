import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import type {
  McpServerConfig,
  Settings as ClaudeSettings,
} from "@anthropic-ai/claude-agent-sdk";
import type { Agent, HomeState } from "@ap/shared";
import {
  connectorRule,
  connectorServer,
  type ConnectorConfig,
} from "./connectors.ts";
import { isRecord, parseJson } from "./json.ts";
import { asideOf, restoreAside, type Heads } from "./reclaim.ts";
import { ROLE_NAME, frontMatter } from "./roles.ts";
import { browserKey } from "./store.ts";

/** The program-mod's plugin directory, which local sessions load directly. */
export const MOD_DIR = new URL("../../mcp/program-mod", import.meta.url)
  .pathname;

/** A commit's id in full, which names the same files for good. */
const COMMIT = /^[0-9a-f]{40}$/;

export interface AgentDirs {
  /** Everything the agent may touch: its clones and its session files. */
  root: string;
  /** Its clone of the program repository, its working directory. */
  cwd: string;
  /** Its clones of the deliverable repositories. */
  extra: string[];
  /** Its browser's DevTools endpoint, which carries its browser key (`store.ts`), when the program has browsers. */
  browser?: string;
  /** Its WebKit's Playwright endpoint, which carries its token, and the playwright-core version it takes, when the program has WebKit. */
  webkit?: { endpoint: string; version: string };
}

/**
 * The program's files on disk:
 *   repos/<name>.git     bare repositories; program.git is the program repository
 *   agents/<name>/...    each agent's clones and session files
 *
 * The root must sit outside any other project, or Claude Code would load that
 * project's CLAUDE.md into every agent.
 */
/**
 * Hosts every agent's Bash reaches, whatever its program adds: the package
 * registries and GitHub, which almost any software work needs.
 */
/**
 * Lock folders pnpm 12 keeps at fixed paths in /tmp, shared by every pnpm of
 * the user: without write access there, `pnpm install` fails in the sandbox
 * with ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK (E35). The platform creates
 * them, since the sandbox can't create folders in /tmp.
 */
export function toolLockDirs(): string[] {
  const uid = process.getuid!();
  return [
    `/private/tmp/pnpm-store-operation-locks-${uid}`,
    `/private/tmp/pnpm-dir-locks-${uid}`,
  ];
}

export const COMMON_DOMAINS = [
  "registry.npmjs.org",
  "pypi.org",
  "files.pythonhosted.org",
  "crates.io",
  "index.crates.io",
  "static.crates.io",
  "proxy.golang.org",
  "sum.golang.org",
  "github.com",
  "codeload.github.com",
  // Files kept with Git LFS.
  "github-cloud.githubusercontent.com",
  "objects.githubusercontent.com",
  "raw.githubusercontent.com",
  "release-assets.githubusercontent.com",
];

/** What a program's agents may reach beyond their own folders: toolchains, data, hosts. */
export interface Reach {
  /** Folders agents may read, such as a toolchain or a test suite. */
  readable?: string[];
  /** Folders agents may write, such as a shared package cache. */
  writable?: string[];
  /** Hosts Bash may reach through the sandbox beyond `COMMON_DOMAINS`, such as a program's own API. */
  domains?: string[];
  /** Whether Bash reaches `COMMON_DOMAINS`: on unless a program turns it off, as a benchmark scored on a public suite's held-out part does. */
  common?: boolean;
  /** Variables every agent's session gets. */
  env?: Record<string, string>;
  /**
   * Owner folders an agent's tools find under its own `XDG_CONFIG_HOME`, by
   * name, read and written in place, such as `{ cloudflare: "<the owner's cf
   * folder>" }` for the owner's `cf` logins. Whatever is there reaches every
   * agent, credentials included: a program shares only what its owner chose to.
   */
  config?: Record<string, string>;
  /**
   * The same, for one agent and no other: folders by the agent's name, such
   * as a production deploy's keys for the agent that deploys.
   */
  agentConfig?: Record<string, Record<string, string>>;
  /**
   * Agents whose commands run outside the sandbox, by name: they reach
   * whatever the owner's account does. For an agent whose work the sandbox
   * stops, such as one that starts browsers of its own.
   */
  unsandboxed?: string[];
  /**
   * Unix sockets Bash may connect to, such as Docker's. A socket to a daemon
   * running as the owner reaches whatever that daemon can: Docker's can mount
   * any folder of the owner's into a container.
   */
  sockets?: string[];
  /** Whether agents may read the web, through WebFetch and WebSearch, as documentation and research need: on unless a program turns it off. */
  web?: boolean;
  /** Whether the program has browsers its agents drive: Chrome (`browser.ts`) wherever it is installed, and WebKit (`webkit.ts`) on macOS when the program reaches the web, unless this says no. */
  browser?: boolean;
  /**
   * The owner's claude.ai connectors the program's agents get, by the name
   * claude.ai shows, such as `VizMode`. None unless the program names them:
   * a connector acts as the owner, with whatever the owner connected it to.
   * The owner's connector to a program (`connector.ts`) is refused by name
   * and by URL: it is the owner's door, and no agent's.
   */
  connectors?: string[];
  /**
   * Public MCP servers over HTTP every agent gets, by name, such as a
   * vendor's documentation search. Only servers that need no credential:
   * whatever is here reaches every session as written.
   */
  mcp?: Record<string, { url: string }>;
  /**
   * A githost the program's agents join, each once it holds a token there: an
   * agent whose folder has `.githost/token` (which githost's join tools write
   * from inside its sandbox) gets a `githost` MCP server at `mcp` with that
   * token as its bearer, and githost's plugin, which delivers what githost
   * settles for the agent into its session. Others get neither.
   *
   * `plugin` is the plugin's folder in a copy no agent can write, such as a
   * release the owner checked out at a verified commit: its module runs in
   * Claude Code, outside the sandbox, as the owner, so a copy from a
   * repository agents push to would let any of them run code as the owner.
   */
  githost?: {
    mcp: string;
    plugin: string;
    /**
     * The program repository on that githost, once it is the program's
     * primary copy: each agent's program clone then fetches and pushes there,
     * as itself, with the credentials enrollment wrote for it. Null while the
     * daemon's own copy is primary. Asked at each session start.
     */
    record?: () => string | null;
    /**
     * A deliverable repository's primary copy on that githost, once the
     * repository has moved there, for agents who have joined it; null while the
     * daemon's copy is primary. Asked for each repository at each session start.
     */
    home?: (repo: string) => string | null;
    /**
     * Gives an agent its identity on that githost: an account and its
     * credentials in `.githost/` in the agent's folder. Run, while the githost
     * is primary, for an agent that hasn't joined, at its session start.
     */
    enroll?: (name: string, lead: boolean) => void;
    /**
     * Whether the identity in an agent's folder (`.githost/`) is one on this
     * githost. An agent keeps its folder when the program changes githosts, and
     * a token from the last one must not be sent to this one. Any is, when
     * absent.
     */
    ours?: (agentRoot: string) => boolean;
    /**
     * Whether an agent joins at its session start while the program's
     * repositories stay with the daemon, so its statuses, spend and messages
     * are on the githost and its pushes aren't. Once `record` gives a home,
     * every agent joins.
     */
    joins?: (name: string, lead: boolean) => boolean;
    /**
     * Stops an agent's account there when the agent ends here, and starts the
     * account again when the agent is resumed. Otherwise the githost goes on
     * showing an ended agent as at work, and may start a second one. Retiring an
     * agent here only stops its account: a githost hands what a retired account
     * held to whoever made the account, and can't undo it. Rejects when the
     * githost didn't do it, and is tried again later.
     */
    follow?: (name: string, state: HomeState) => Promise<void>;
  };
}

export class Workspace {
  readonly root: string;
  readonly repos: string;
  readonly agents: string;
  readonly reach: Reach;
  /** Where agents reach their browsers, when the program has them: each adds its browser key. */
  browser: string | null = null;
  /** Where agents reach their WebKits, and the playwright-core version a client must match, when the program has them. */
  webkit: { base: string; version: string } | null = null;
  /** The program's connectors, as the daemon found them on the owner's account when it started (`findConnectors`). */
  connectors: Record<string, ConnectorConfig> = {};
  /**
   * The name the owner gives this program's own connector on claude.ai, whose
   * tools every agent's session is denied: a local one never loads it, under
   * its strict MCP config, but a cloud session gets every connector on the
   * account from its host.
   */
  ownerConnector: string | null = null;

  /** The repository whose `main` holds the program's roles. */
  readonly rolesRepo: string;

  constructor(root: string, reach: Reach = {}, rolesRepo = "program") {
    this.root = root;
    this.reach = reach;
    this.rolesRepo = rolesRepo;
    this.repos = join(root, "repos");
    this.agents = join(root, "agents");
    mkdirSync(this.repos, { recursive: true });
    for (const d of toolLockDirs())
      mkdirSync(d, { recursive: true, mode: 0o700 });
    mkdirSync(this.agents, { recursive: true });
  }

  /** Where the repositories' hooks report pushes, for the daemon to read. */
  get pushLog(): string {
    return join(this.repos, ".pushes.log");
  }

  /**
   * Installs the hooks of every bare repository. The post-receive hook
   * reports each push through a file the daemon reads, with the agent the
   * daemon authenticated as its pusher.
   *
   * Agents may rewrite and delete any branch but `main`: rewriting a proposal
   * is ordinary work, and what a branch is for is the program's to decide. What
   * the platform keeps is that nothing is lost. A reflog doesn't outlive its
   * branch, so the tip a push rewinds or deletes is kept under
   * `refs/archive/<ref>/<time>`, which agents can fetch and can't push to.
   * `main` is never deleted or rewound. A commit's author is whatever its
   * author's git said, as git has it everywhere; the push log says who pushed.
   */
  installHooks(): void {
    const receive = `#!/bin/sh
# Installed by the agent-programs daemon: reports each updated ref. The pusher
# is the agent the daemon authenticated for the push (REMOTE_USER); a push
# without one is the platform's own.
repo=$(basename "$PWD" .git)
pusher="\${REMOTE_USER:-platform}"
zero=0000000000000000000000000000000000000000
when=$(date -u +%Y%m%dT%H%M%SZ)
while read old new ref; do
  case "$ref" in refs/archive/*) continue ;; esac
  if [ "$old" != "$zero" ] && { [ "$new" = "$zero" ] || ! git merge-base --is-ancestor "$old" "$new"; }; then
    git update-ref "refs/archive/\${ref#refs/}/$when-$(echo "$old" | cut -c1-12)" "$old"
  fi
  subject=$(git log -1 --format=%s "$new" 2>/dev/null | tr '\\t' ' ')
  printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$repo" "$ref" "$old" "$new" "$pusher" "$subject" >> '${this.pushLog}'
done
`;
    const guard = `#!/bin/sh
# Installed by the agent-programs daemon: the tips kept under refs/archive
# are the platform's alone. Any branch, main included, can be rewritten: the
# post-receive hook keeps every tip a push replaces under refs/archive.
# A repository that has moved to a githost names its new home in its file
# moved. From then on only the loop that follows it there (REMOTE_USER
# mirror) writes here, since anything else would be overwritten unseen.
if [ -f moved ] && [ -n "$REMOTE_USER" ] && [ "$REMOTE_USER" != mirror ]; then
  echo "this repository lives at $(cat moved) now: git remote set-url origin $(cat moved), then push again" >&2
  exit 1
fi
while read old new ref; do
  case "$ref" in refs/archive/*)
    if [ -n "$REMOTE_USER" ]; then echo "refs/archive is the platform's record of rewritten branches; fetch from it, don't push to it" >&2; exit 1; fi
    ;;
  esac
done
`;
    for (const f of readdirSync(this.repos)) {
      if (!f.endsWith(".git")) continue;
      const bare = join(this.repos, f);
      writeFileSync(join(bare, "hooks", "post-receive"), receive, {
        mode: 0o755,
      });
      writeFileSync(join(bare, "hooks", "pre-receive"), guard, { mode: 0o755 });
      // A reflog for every ref, so nothing that lands is lost.
      git(bare, "config", "core.logAllRefUpdates", "always");
    }
  }

  /**
   * Points the program repository's cloud agents at the daemon: its `.mcp.json`
   * names the relay channel, and the session's id identifies the agent (E21).
   * Local agents and the lead use their own MCP config only, so it doesn't
   * touch them. Committed to `main` by the platform when it changes.
   */
  connectCloud(base: string): void {
    const mcp =
      JSON.stringify(
        {
          mcpServers: {
            program: {
              type: "http",
              url: `${base}/mcp`,
              headers: {
                "X-Agent-Session": "${CLAUDE_CODE_REMOTE_SESSION_ID}",
              },
            },
          },
        },
        null,
        2,
      ) + "\n";
    const bare = join(this.repos, "program.git");
    const onMain = (path: string) =>
      git(bare, "ls-tree", "--name-only", "main", path) !== ""
        ? git(bare, "show", `main:${path}`)
        : "";
    const current = onMain(".mcp.json");
    // A cloud session gets every connector on the owner's account, the
    // owner's own connector to this program among them, so the settings it
    // loads from the repository deny that connector's tools.
    const settingsNow = onMain(".claude/settings.json");
    const settings =
      this.ownerConnector !== null
        ? denying(settingsNow, connectorRule(this.ownerConnector))
        : null;
    const changes: Array<[string, string]> = [];
    if (current.trim() !== mcp.trim()) changes.push([".mcp.json", mcp]);
    if (settings !== null && settings.trim() !== settingsNow.trim())
      changes.push([".claude/settings.json", settings]);
    if (!changes.length) return;
    const work = mkdtempSync(join(tmpdir(), "ap-connect-"));
    try {
      git(work, "clone", "--quiet", bare, ".");
      for (const [path, text] of changes) {
        mkdirSync(dirname(join(work, path)), { recursive: true });
        writeFileSync(join(work, path), text);
        git(work, "add", path);
      }
      git(
        work,
        "-c",
        "user.name=platform",
        "-c",
        "user.email=platform@agents.invalid",
        "commit",
        "--quiet",
        "-m",
        "platform: connect cloud agents to the program",
      );
      git(work, "push", "--quiet", "origin", "main");
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }

  /**
   * The commit a repository's `main` stands at, the program's unless named, or
   * null. Every session asks for its guide as its prompt is composed, and a
   * process takes a second to start on a busy machine, which the whole daemon
   * waits out. So the ref is read from its file where it has one, and git asked
   * where it hasn't.
   */
  main(repo = "program"): string | null {
    try {
      const ref = readFileSync(
        join(this.repos, `${repo}.git`, "refs", "heads", "main"),
        "utf8",
      ).trim();
      if (COMMIT.test(ref)) return ref;
    } catch {
      // Packed, or there is no main.
    }
    try {
      return (
        execFileSync(
          "git",
          ["rev-parse", "--verify", "--quiet", "main^{commit}"],
          {
            cwd: join(this.repos, `${repo}.git`),
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"],
          },
        ).trim() || null
      );
    } catch {
      return null;
    }
  }

  /**
   * The program repository's `CLAUDE.md` on `main`, or at commit `at`, with its
   * `@path` imports expanded from the same commit, as Claude Code expands them.
   * Null when there is none.
   */
  programContext(at = "main"): string | null {
    const top = this.onMain("CLAUDE.md", at);
    if (top === null) return null;
    return top
      .split("\n")
      .map((line) => {
        const m = /^@(\S+)\s*$/.exec(line);
        return m ? (this.onMain(m[1]!, at) ?? line) : line;
      })
      .join("\n");
  }

  /**
   * The roles the program defines, the files `roles/<name>.md` on `main` of
   * the repository that holds them (`rolesRepo`), or at its commit `at`, with
   * the one-line description each gives in its front matter. Null when there
   * is no `roles/`: a program founded before programs defined their roles.
   */
  roles(
    at = "main",
  ): Array<{ name: string; description: string | null }> | null {
    const listing = this.atCommit(
      at,
      ["ls-tree", "--name-only", at, "roles/"],
      this.rolesRepo,
    );
    if (listing === null) return null;
    const names = listing
      .split("\n")
      .map((p) => /^roles\/([a-z][a-z0-9-]*)\.md$/.exec(p)?.[1])
      .filter((n): n is string => n !== undefined && n !== "");
    if (!names.length && !listing.trim()) return null;
    return names.map((name) => ({
      name,
      description:
        frontMatter(this.role(name, at) ?? "").fields.description ?? null,
    }));
  }

  /** The text of `roles/<name>.md` on `main` of the roles' repository, or at its commit `at`, or null. */
  role(name: string, at = "main"): string | null {
    return ROLE_NAME.test(name)
      ? this.atCommit(at, ["show", `${at}:roles/${name}.md`], this.rolesRepo)
      : null;
  }

  /** A file as it stands on the program repository's `main`, or at commit `at`, or null. */
  private onMain(path: string, at = "main"): string | null {
    return this.atCommit(at, ["show", `${at}:${path}`]);
  }

  /** What git answered about the commit last read in each repository, by its arguments. */
  private readonly read = new Map<
    string,
    { commit: string; answers: Map<string, string> }
  >();

  /**
   * What `git ...args`, a read of a repository at `at`, the program's unless
   * named, answers, or null when it fails. A commit doesn't change, so an
   * answer about one is kept until another is read; a branch's is asked for
   * each time.
   */
  private atCommit(
    at: string,
    args: string[],
    repo = "program",
  ): string | null {
    let read = this.read.get(repo);
    if (read === undefined) {
      read = { commit: "", answers: new Map() };
      this.read.set(repo, read);
    }
    const key = args.join("\0");
    if (COMMIT.test(at)) {
      if (read.commit !== at) {
        read.commit = at;
        read.answers.clear();
      }
      const kept = read.answers.get(key);
      if (kept !== undefined) return kept;
    }
    try {
      const answer = execFileSync("git", args, {
        cwd: join(this.repos, `${repo}.git`),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      if (COMMIT.test(at)) read.answers.set(key, answer);
      return answer;
    } catch {
      return null;
    }
  }

  /** The deliverable repositories, every bare repository but the program's. */
  /** A repository's home on the program's githost, once it has moved there; null while the daemon's copy is primary. */
  homeOf(repo: string): string | null {
    const g = this.reach.githost;
    if (g === undefined) return null;
    return repo === "program"
      ? (g.record?.() ?? null)
      : (g.home?.(repo) ?? null);
  }

  deliverables(): string[] {
    return readdirSync(this.repos)
      .filter((f) => f.endsWith(".git") && f !== "program.git")
      .map((f) => f.slice(0, -4));
  }

  /**
   * Each deliverable repository's instructions as they stand on its `main`:
   * `AGENTS.md`, or `CLAUDE.md` where it has none, with `@path` imports
   * expanded from the same commit. Agents load no settings from their clones,
   * and a deliverable is cloned beside the program clone rather than under
   * it, so Claude Code would read neither file on its own.
   */
  deliverableContexts(): Array<{ repo: string; file: string; text: string }> {
    const out: Array<{ repo: string; file: string; text: string }> = [];
    for (const repo of this.deliverables()) {
      const show = (path: string): string | null => {
        try {
          return execFileSync("git", ["show", `main:${path}`], {
            cwd: join(this.repos, `${repo}.git`),
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"],
          });
        } catch {
          return null;
        }
      };
      for (const file of ["AGENTS.md", "CLAUDE.md"]) {
        const top = show(file);
        if (top === null || top.trim() === "") continue;
        const text = top
          .split("\n")
          .map((line) => {
            const m = /^@(\S+)\s*$/.exec(line);
            return m ? (show(m[1]!) ?? line) : line;
          })
          .join("\n");
        out.push({ repo, file, text: text.trimEnd() });
        break;
      }
    }
    return out;
  }

  /**
   * Where agents reach the repositories: the daemon's git server on the agents'
   * port. Set when the daemon listens. Agents never touch the bare repositories
   * on disk, so their hooks and config stay the platform's, and every push is
   * made as the agent the daemon authenticated.
   */
  gitBase: string | null = null;

  /**
   * Clones the repositories an agent works in, once, and points them, and any
   * clone the agent makes itself, at the daemon's git server with its token.
   * Done on every start, since the port can change across restarts.
   */
  prepare(agent: Agent, token: string): AgentDirs {
    if (this.gitBase === null)
      throw new Error("the daemon is not listening for git yet");
    const root = join(this.agents, agent.name);
    mkdirSync(join(root, ".session"), { recursive: true });
    mkdirSync(join(root, "tmp"), { recursive: true });
    // The owner's config folders the program shares, linked in place under the
    // agent's XDG_CONFIG_HOME, so a token a tool refreshes stays fresh for the
    // owner and every agent alike.
    const config = join(root, ".session", "config");
    mkdirSync(config, { recursive: true });
    for (const entry of readdirSync(config, { withFileTypes: true }))
      if (entry.isSymbolicLink()) rmSync(join(config, entry.name));
    for (const [name, path] of Object.entries(this.configFor(root))) {
      rmSync(join(config, name), { recursive: true, force: true });
      symlinkSync(path, join(config, name));
    }
    // Claude Code's sandbox gives every command the machine's shared temporary
    // folder, whatever the environment says, and zsh a TMPPREFIX for its
    // heredocs inside it, which is closed to agents; the file it sources before
    // each command is how the agent's own reaches its commands.
    writeFileSync(
      join(root, ".session", "env.sh"),
      [
        `export TMPDIR=${JSON.stringify(join(root, "tmp"))}`,
        `export TMPPREFIX=${JSON.stringify(join(root, "tmp", "zsh"))}`,
        ...toolchainEnv(),
        "",
      ].join("\n"),
    );
    // The agent's own git config: its identity for every repository it commits
    // in, its own clones and worktrees included, and its credential for the
    // daemon's git server. No upstream tracking: Claude Code's sandbox won't
    // let an agent write a clone's .git/config, so a checkout that records an
    // upstream fails after writing the index and leaves HEAD and the index on
    // different branches. Nor can `git push -u` record one, so a plain push
    // sends the current branch to its own name rather than being refused for
    // having no upstream. Never tidied on its own: a clone's packs are shared
    // with every other's, and git's clean-up would write each clone a copy of
    // them. What it does pack is on two threads, as many agents share the
    // machine.
    writeFileSync(
      join(root, ".session", "gitconfig"),
      [
        "[user]",
        `\tname = ${agent.name}`,
        `\temail = ${agent.name}@agents.invalid`,
        "[branch]",
        "\tautoSetupMerge = false",
        "[push]",
        "\tdefault = current",
        "[gc]",
        "\tauto = 0",
        "[pack]",
        "\tthreads = 2",
        `[http "${this.gitBase}/"]`,
        `\textraHeader = Authorization: Bearer ${token}`,
        "",
      ].join("\n"),
      { mode: 0o600 },
    );
    // An agent joins the program's githost once that is the repositories'
    // primary copy, or earlier where the program says so. Only a primary copy
    // changes where its clones fetch and push: there, as the agent itself.
    const githost = this.reach.githost;
    const record = githost?.record?.() ?? null;
    const lead = agent.role !== "worker";
    let joined = false;
    if (record !== null || githost?.joins?.(agent.name, lead) === true) {
      const own = join(root, ".githost", "gitconfig");
      const has = () => existsSync(own) && (githost?.ours?.(root) ?? true);
      if (!has())
        try {
          githost?.enroll?.(agent.name, lead);
        } catch (err) {
          console.error(`enrolling ${agent.name} on githost failed`, err);
        }
      if (record !== null && has()) {
        appendFileSync(
          join(root, ".session", "gitconfig"),
          `[include]\n\tpath = ${own}\n`,
        );
        joined = true;
      }
    }
    const clone = (repo: string): string => {
      const dir = join(root, repo);
      if (!existsSync(join(dir, ".git"))) {
        const bare = join(this.repos, `${repo}.git`);
        if (!existsSync(dir)) git(root, "clone", "--quiet", bare, dir);
        else {
          // The folder is there without its clone (removed by hand, or a
          // pass cut short): clone beside it, move the repository in, and
          // check out, keeping what the agent left there.
          const beside = mkdtempSync(join(root, `.${repo}-clone-`));
          try {
            git(
              root,
              "clone",
              "--quiet",
              "--no-checkout",
              bare,
              join(beside, repo),
            );
            renameSync(join(beside, repo, ".git"), join(dir, ".git"));
          } finally {
            rmSync(beside, { recursive: true, force: true });
          }
          git(dir, "reset", "--quiet", "--hard");
        }
        keepShared(dir);
        restoreHeads(dir, join(root, ".session", "reclaimed", `${repo}.json`));
        restoreAside(dir, asideOf(root, repo));
      }
      const home = !joined
        ? null
        : repo === "program"
          ? record
          : (this.reach.githost?.home?.(repo) ?? null);
      git(
        dir,
        "remote",
        "set-url",
        "origin",
        home ?? `${this.gitBase}/${repo}.git`,
      );
      return dir;
    };
    return {
      root,
      cwd: clone("program"),
      extra: this.deliverables().map(clone),
      ...(this.browser !== null
        ? { browser: `${this.browser}/${browserKey(token)}` }
        : {}),
      ...(this.webkit
        ? {
            webkit: {
              endpoint: `${this.webkit.base}/${browserKey(token)}`,
              version: this.webkit.version,
            },
          }
        : {}),
    };
  }

  /** The owner's config folders the agent in `root` reaches: the program's, and its own. */
  private configFor(root: string): Record<string, string> {
    return {
      ...this.reach.config,
      ...this.reach.agentConfig?.[basename(root)],
    };
  }

  /**
   * The environment an agent's session gets: an allowlist, never the daemon's
   * own. Git reads no global or system config, which lives in the owner's home.
   */
  env(dirs: AgentDirs): Record<string, string> {
    return { ...ownerEnv(), ...this.sessionEnv(dirs) };
  }

  /**
   * The MCP servers an agent's session gets, and the only ones, since every
   * session's MCP config is strict: the platform's, and the connectors its
   * program names (E34).
   */
  mcpServers(
    mcpUrl: string,
    token: string,
    dirs: AgentDirs,
  ): Record<string, McpServerConfig> {
    const githost = this.githostToken(dirs);
    return {
      program: {
        type: "http",
        url: mcpUrl,
        headers: { Authorization: `Bearer ${token}` },
        timeout: 15 * 60 * 1000,
      },
      ...Object.fromEntries(
        Object.entries(this.connectors).map(([name, c]) => [
          connectorServer(name),
          { ...c },
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(this.reach.mcp ?? {}).map(([name, s]) => [
          name,
          { type: "http" as const, url: s.url },
        ]),
      ),
      ...(githost === null || this.reach.githost === undefined
        ? {}
        : {
            githost: {
              type: "http" as const,
              url: this.reach.githost.mcp,
              headers: { Authorization: `Bearer ${githost}` },
            },
          }),
    };
  }

  /** Whether the agent has an account on the program's githost that follows it (`Reach.githost.follow`). */
  hasHome(name: string): boolean {
    const g = this.reach.githost;
    const root = join(this.agents, name);
    return (
      g?.follow !== undefined &&
      existsSync(join(root, ".githost", "token")) &&
      g.ours?.(root) !== false
    );
  }

  /** Has that account follow what became of the agent here. */
  async tellHome(name: string, state: HomeState): Promise<void> {
    await this.reach.githost?.follow?.(name, state);
  }

  /** The agent's githost token, when the program has a githost and the agent has joined it. */
  githostToken(dirs: AgentDirs): string | null {
    const githost = this.reach.githost;
    if (githost === undefined || githost.ours?.(dirs.root) === false)
      return null;
    let token: string;
    try {
      token = readFileSync(join(dirs.root, ".githost", "token"), "utf8").trim();
    } catch {
      return null;
    }
    return /^[\x21-\x7e]+$/.test(token) ? token : null;
  }

  /**
   * githost's plugin, copied from the program's trusted folder into the
   * session's folder of plugins, for an agent that has joined githost; its
   * tests stay behind. Built afresh at each start, after the program's own
   * plugins, so it replaces any the program keeps under the same name.
   * Returns its folder, or null.
   */
  githostPlugin(dirs: AgentDirs): string | null {
    const from = this.reach.githost?.plugin;
    const to = join(dirs.root, ".session", "program-plugins", "githost");
    rmSync(to, { recursive: true, force: true });
    if (from === undefined || this.githostToken(dirs) === null) return null;
    if (!existsSync(join(from, ".claude-plugin", "plugin.json"))) return null;
    cpSync(from, to, {
      recursive: true,
      filter: (src) =>
        !/[/\\](?:test|node_modules)(?:[/\\]|$)/.test(src.slice(from.length)),
    });
    return to;
  }

  /**
   * The variables that are the agent's own: its git config, its temporary
   * folder, and the program's reach. A temporary folder shared with every
   * other session on the machine lets agents collide on each other's runs, a
   * cleanup of one session's leftovers reach another's, and an agent read the
   * owner's own sessions' files. CLAUDE_CODE_TMPDIR moves Claude Code's own
   * temporary files; CLAUDE_ENV_FILE, sourced before each command, gives the
   * commands the agent's TMPDIR, which the sandbox would otherwise replace.
   */
  sessionEnv(dirs: AgentDirs): Record<string, string> {
    const gitconfig = join(dirs.root, ".session", "gitconfig");
    const tmp = join(dirs.root, "tmp");
    return {
      ...this.reach.env,
      TMPDIR: tmp,
      CLAUDE_CODE_TMPDIR: tmp,
      CLAUDE_ENV_FILE: join(dirs.root, ".session", "env.sh"),
      GIT_CONFIG_GLOBAL: gitconfig,
      GIT_CONFIG_NOSYSTEM: "1",
      XDG_CONFIG_HOME: join(dirs.root, ".session", "config"),
      ...(dirs.browser !== undefined ? { PROGRAM_BROWSER: dirs.browser } : {}),
      ...(dirs.webkit
        ? {
            PROGRAM_WEBKIT: dirs.webkit.endpoint,
            PROGRAM_WEBKIT_PLAYWRIGHT: dirs.webkit.version,
          }
        : {}),
    };
  }

  /**
   * Claude Code settings for an agent's session: tools reach only its own
   * directory, Bash runs in the sandbox with only the network its program
   * reaches, and anything not allowed is denied rather than asked, because no
   * one is there to answer. Claude Code's own messaging is denied so every
   * message takes the program's path.
   */
  settings(dirs: AgentDirs): ClaudeSettings {
    const own = `/${dirs.root}/**`;
    // The session's own controls, which the platform writes and the agent
    // only reads: Claude Code reloads a settings file it watches, so an agent
    // able to write one could add hooks that run outside the sandbox.
    const controls = [
      "settings.json",
      "mcp.json",
      "gitconfig",
      "env.sh",
      "program-plugin",
    ].map((f) => join(dirs.root, ".session", f));
    return {
      // Also here, not only in the process environment: a background session
      // (the program lead's) runs in Claude Code's service, whose environment
      // is its own (E18).
      env: this.sessionEnv(dirs),
      permissions: {
        defaultMode: "dontAsk",
        allow: [
          // Read rules govern Grep and Glob too, where Claude Code has them
          // (2.1.341 searches through Bash, in the sandbox); a bare Grep or
          // Glob would search every file on the machine.
          `Read(${own})`,
          `Edit(${own})`,
          `Write(${own})`,
          "Bash",
          ...(this.reach.readable ?? []).map((d) => `Read(/${d}/**)`),
          "mcp__program",
          // An agent's own githost connection, which exists only once it has joined.
          ...(this.reach.githost === undefined ? [] : ["mcp__githost"]),
          ...Object.keys(this.reach.mcp ?? {}).map((n) => `mcp__${n}`),
          ...(this.reach.connectors ?? []).map(connectorRule),
          "ToolSearch",
          "Task",
          "Agent",
          "TodoWrite",
          "Skill",
          "CronCreate",
          "CronDelete",
          "CronList",
          "Monitor",
          ...((this.reach.web ?? true) ? ["WebFetch", "WebSearch"] : []),
        ],
        deny: [
          "SendMessage",
          "ListAgents",
          "RemoteTrigger",
          "PushNotification",
          ...((this.reach.web ?? true) ? [] : ["WebFetch", "WebSearch"]),
          // The owner's connector to this program, which acts as the owner.
          ...(this.ownerConnector !== null
            ? [connectorRule(this.ownerConnector)]
            : []),
          // The owner's own Chrome, through the Claude in Chrome extension,
          // which the owner's config can turn on for every session (E29).
          "mcp__claude-in-chrome",
          ...controls.flatMap((c) => [
            `Edit(/${c})`,
            `Write(/${c})`,
            `Edit(/${c}/**)`,
            `Write(/${c}/**)`,
          ]),
        ],
      },
      // Inline shell in skills and commands runs as they load; the program
      // plugin strips it, and this is the second lock on the same door.
      disableSkillShellExecution: true,
      // Claude Code refuses a background session's edits to a git checkout
      // until it enters a worktree, so it doesn't disturb whoever else uses the
      // checkout. An agent's clones are its own, so the guard only sends the
      // program lead into a worktree its clone never sees, on a branch it then
      // pushes by mistake.
      worktree: { bgIsolation: "none" },
      // Claude Code's auto-memory keeps an agent's notes in the owner's
      // ~/.claude/projects, outside its folder and its sandbox, where no other
      // agent can read them, and loads them into any later session at the same
      // path. The program repository is the program's memory (E30).
      autoMemoryEnabled: false,
      sandbox:
        this.reach.unsandboxed?.includes(basename(dirs.root)) === true
          ? { enabled: false }
          : {
              enabled: true,
              failIfUnavailable: true,
              autoAllowBashIfSandboxed: true,
              allowUnsandboxedCommands: false,
              filesystem: {
                // Closed: the owner's home; the program's own folder, which holds
                // every agent's token and the owner's (inside the home today, but
                // nothing requires it); and the machine's shared Claude Code folder,
                // which holds the owner's own sessions' outputs. Writing there stays
                // open, since the sandbox's shell records its working directory there
                // after every command.
                denyRead: [
                  homedir(),
                  this.root,
                  `/private/tmp/claude-${process.getuid!()}`,
                ],
                allowRead: [
                  dirs.root,
                  ...(this.reach.readable ?? []),
                  ...(this.reach.writable ?? []),
                  ...Object.values(this.configFor(dirs.root)),
                ],
                allowWrite: [
                  dirs.root,
                  ...(this.reach.writable ?? []),
                  ...Object.values(this.configFor(dirs.root)),
                  ...toolLockDirs(),
                ],
                // And no writing into the shared Claude Code folder's
                // subfolders, which hold the owner's sessions' scratchpads and
                // task outputs, some of them scripts those sessions run. Its
                // top level stays writable: the sandbox's shell writes its
                // working directory there. (The sandbox's `/**` also matches
                // nothing, so `*/**` would close the top level too.)
                denyWrite: [
                  ...controls,
                  `/private/tmp/claude-${process.getuid!()}/*/*/**`,
                ],
              },
              // Loopback, which every agent needs: its clones fetch and push
              // over HTTP to the daemon's git server, which the sandbox reaches
              // only with local binding allowed, and the program's own dev
              // servers listen there, on IPv4 or IPv6 (workerd's prerender
              // server connects over ::1). The daemon's ports each ask for
              // their own credential. Beyond loopback, the common registries
              // and GitHub, and whatever the program adds.
              network: {
                allowedDomains: [
                  ...new Set([
                    "127.0.0.1",
                    "::1",
                    "localhost",
                    ...((this.reach.common ?? true) ? COMMON_DOMAINS : []),
                    ...(this.reach.domains ?? []),
                  ]),
                ],
                allowLocalBinding: true,
                ...((this.reach.sockets ?? []).length > 0
                  ? { allowUnixSockets: this.reach.sockets }
                  : {}),
              },
              // macOS's trust service, for commands that check TLS with it rather
              // than with roots of their own: pnpm 12 fails every registry fetch
              // without it ("invalid peer certificate: OSStatus -26276"). It fetches
              // whatever a certificate names, so it reaches past the domains above,
              // which a program that reaches the web already does through WebFetch.
              // Without the web, installs come from the program's store only.
              ...((this.reach.web ?? true)
                ? { enableWeakerNetworkIsolation: true }
                : {}),
            },
    };
  }
}

/**
 * Puts a fresh clone back on the branches the clone it replaces had, as
 * `reclaim` recorded them when it removed that one: every local branch whose
 * commit the clone has, and HEAD where it was. A branch whose commit lives only
 * under `refs/archive/` isn't fetched, and stays where the clone put it. The
 * record goes once used, so a later clone starts from `main` again.
 */
function isHeads(value: unknown): value is Heads {
  const nullable = (v: unknown) => v === null || typeof v === "string";
  return (
    isRecord(value) &&
    nullable(value.head) &&
    nullable(value.commit) &&
    isRecord(value.branches) &&
    Object.values(value.branches).every((sha) => typeof sha === "string")
  );
}

function restoreHeads(dir: string, record: string): void {
  if (!existsSync(record)) return;
  try {
    const read = parseJson(readFileSync(record, "utf8"));
    if (!isHeads(read)) throw new Error(`${record} is not a record of heads`);
    const { head, commit, branches } = read;
    const has = (sha: string): boolean => {
      try {
        git(dir, "cat-file", "-e", `${sha}^{commit}`);
        return true;
      } catch {
        return false;
      }
    };
    // The branch checked out, which `git branch --force` can't move.
    let on: string | null = git(
      dir,
      "symbolic-ref",
      "--quiet",
      "--short",
      "HEAD",
    );
    const tip = head === null ? undefined : branches[head];
    if (head !== null && tip !== undefined && tip !== "" && has(tip)) {
      git(dir, "checkout", "--quiet", "--no-track", "-B", head, tip);
      on = head;
    } else if (head === null && commit !== null && has(commit)) {
      git(dir, "checkout", "--quiet", "--detach", commit);
      on = null;
    }
    for (const [name, sha] of Object.entries(branches)) {
      if (name !== on && has(sha))
        git(dir, "branch", "--quiet", "--force", "--no-track", name, sha);
    }
  } catch (err) {
    console.error(`restoring the branches of ${dir} failed`, err);
  } finally {
    rmSync(record, { force: true });
  }
}

/**
 * How hard an agent thinks. Leads run at high: what they decide steers everyone
 * under them. An agent directly under the program lead holds an area of its own,
 * whatever its role file is called, so it counts as one. The rest keep Claude
 * Code's default. It travels in the settings, not as an option, because a
 * background session is restarted in place only while its options are unchanged.
 */
export function effortOf(
  agent: Pick<Agent, "role" | "depth">,
): { effortLevel: "high" } | Record<string, never> {
  return agent.role !== "worker" || agent.depth <= 1
    ? { effortLevel: "high" }
    : {};
}

/** The part of the daemon's environment a session it starts keeps: an allowlist, which leaves out whatever would make it believe it is nested in a session. */
export function ownerEnv(): Record<string, string> {
  const keep = [
    "PATH",
    "HOME",
    "USER",
    "LOGNAME",
    "SHELL",
    "LANG",
    "LC_ALL",
    "TERM",
    "TMPDIR",
    // Claude credentials as a token, which take precedence over the login.
    "CLAUDE_CODE_OAUTH_TOKEN",
  ];
  const env: Record<string, string> = {};
  for (const k of keep) {
    const v = process.env[k];
    if (v !== undefined && v !== "") env[k] = v;
  }
  return env;
}

/** The smallest pack worth sharing, in bytes. */
const SHARED_PACK = 10 * 2 ** 20;

/**
 * Has git leave a new clone's large packs alone. A clone made on this machine
 * is hard links to the platform's packs, so every agent's copy of a history
 * takes up one copy's space; without this, git's tidying would one day give
 * each agent a copy of its own.
 */
export function keepShared(clone: string): void {
  const packs = join(clone, ".git", "objects", "pack");
  for (const name of readdirSync(packs))
    if (
      name.endsWith(".pack") &&
      statSync(join(packs, name)).size >= SHARED_PACK
    )
      writeFileSync(
        join(packs, name.replace(/\.pack$/, ".keep")),
        "shared with the platform's copy\n",
      );
}

let toolchain: string[] | undefined;

/**
 * Shell lines that put Apple's real compiler and git ahead of the stand-ins in
 * /usr/bin, or none off macOS or without Apple's tools. A stand-in looks up
 * the tool it stands for and keeps the answer in the machine's shared
 * temporary folder, which agents can't write: in their sandbox every `cc`
 * starts `xcodebuild` to look again, so a build of many C files takes many
 * times as long and loads the whole machine (E39). Homebrew's and the owner's
 * own tools still come first.
 */
export function toolchainEnv(): string[] {
  toolchain ??= findToolchain();
  return toolchain;
}

function findToolchain(): string[] {
  if (process.platform !== "darwin") return [];
  const xcrun = (...args: string[]) =>
    execFileSync("xcrun", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  try {
    const dirs = new Set(
      ["clang", "git"].map((tool) => dirname(xcrun("--find", tool))),
    );
    const real = [...dirs].join(":");
    return [
      `export SDKROOT=${JSON.stringify(xcrun("--show-sdk-path"))}`,
      `case ":$PATH:" in *":${real}:"*) ;; *":/usr/bin:"*) PATH=":$PATH:"; PATH="\${PATH%%:/usr/bin:*}:${real}:/usr/bin:\${PATH#*:/usr/bin:}"; PATH="\${PATH#:}"; export PATH="\${PATH%:}" ;; esac`,
    ];
  } catch {
    return [];
  }
}

/** Runs git in `cwd`; a trailing `{ env }` replaces the environment, as an agent's own. */
export function git(
  cwd: string,
  ...args: Array<string | { env: Record<string, string> }>
): string {
  const last = args[args.length - 1];
  const env =
    typeof last === "object"
      ? last.env
      : { ...process.env, GIT_CONFIG_NOSYSTEM: "1" };
  const argv = args.filter((a): a is string => typeof a === "string");
  return execFileSync("git", argv, { cwd, encoding: "utf8", env }).trim();
}

const execFileAsync = promisify(execFile);

/** `git`, without blocking the process: for anything that may call back into the daemon. */
export async function gitAsync(
  cwd: string,
  ...args: Array<string | { env: Record<string, string> }>
): Promise<string> {
  const last = args[args.length - 1];
  const env =
    typeof last === "object"
      ? last.env
      : { ...process.env, GIT_CONFIG_NOSYSTEM: "1" };
  const argv = args.filter((a): a is string => typeof a === "string");
  return (
    await execFileAsync("git", argv, {
      cwd,
      encoding: "utf8",
      env,
      maxBuffer: 64 << 20,
    })
  ).stdout.trim();
}

/**
 * Claude Code settings, as `text` holds them, with `rule` among their denied
 * tools: the text itself when they deny it already, and null when it isn't
 * settings that can be read, which are left alone.
 */
export function denying(text: string, rule: string): string | null {
  const settings: unknown = text.trim() ? parseJson(text) : {};
  if (!isRecord(settings) || Array.isArray(settings)) return null;
  const permissions = isRecord(settings.permissions)
    ? settings.permissions
    : {};
  settings.permissions = permissions;
  const deny: unknown[] = Array.isArray(permissions.deny)
    ? permissions.deny
    : [];
  permissions.deny = deny;
  if (deny.includes(rule)) return text;
  deny.push(rule);
  return JSON.stringify(settings, null, 2) + "\n";
}
