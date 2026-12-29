import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stringField } from "./json.ts";
import type { AgentDirs } from "./workspace.ts";

/** What a program can share with its agents through its repository's `.claude/`. */
const PARTS = ["skills", "agents", "commands"] as const;

/**
 * The program's own skills, subagents and commands, from the agent's clone of
 * the program repository, as plugins its session loads: those under
 * `.claude/{skills,agents,commands}` as one plugin named `program`, and each
 * whole plugin the program keeps under `.claude/plugins/<name>/`, with its own
 * name, so a plugin brought in from elsewhere keeps its skills' names. Sessions
 * on this machine load no settings from their clone, because hooks there would
 * run outside the sandbox as the owner, and any agent can commit to the
 * repository. Skills, subagents and commands can carry the same risk, in their
 * frontmatter (hooks, shell, MCP servers) and in inline shell (`!` before a
 * backticked command), which runs as the file loads.
 *
 * So each plugin is rebuilt from what the clone's HEAD commits, never from the
 * files on disk: a symlink, to `.claude` itself or anywhere under it, brings
 * nothing in. Only skills, subagents and commands come through, never a
 * plugin's hooks or servers. Markdown keeps only the frontmatter keys known to
 * describe it, and loses every `!` before a backtick. Everything else,
 * instructions, references and scripts the agent runs itself in its sandbox,
 * comes through as written.
 *
 * Built afresh at each session start. Returns the plugins' folders, none when
 * the program shares nothing.
 */
export function programPlugins(dirs: AgentDirs): string[] {
  const root = join(dirs.root, ".session", "program-plugins");
  rmSync(root, { recursive: true, force: true });
  rmSync(join(dirs.root, ".session", "program-plugin"), {
    recursive: true,
    force: true,
  });
  const out: string[] = [];
  const own = committed(
    dirs.cwd,
    PARTS.map((p) => `.claude/${p}`),
  );
  const kept = committed(dirs.cwd, [".claude/plugins"]);
  const contents = blobs(
    dirs.cwd,
    [...own, ...kept].map((f) => f.sha),
  );
  if (own.length) {
    out.push(
      build(contents, own, ".claude/", join(root, "program"), {
        name: "program",
        description:
          "The program's own skills, subagents and commands, from its repository, without hooks or shell.",
      }),
    );
  }
  for (const f of kept) {
    const name = f.path.match(
      /^\.claude\/plugins\/([A-Za-z0-9][A-Za-z0-9_-]*)\/\.claude-plugin\/plugin\.json$/,
    )?.[1];
    if (name === undefined || name === "program") continue;
    let manifest: unknown;
    try {
      manifest = JSON.parse(contents.get(f.sha)?.toString("utf8") ?? "");
    } catch {
      continue;
    }
    const prefix = `.claude/plugins/${name}/`;
    const files = kept.filter((k) =>
      PARTS.some((p) => k.path.startsWith(`${prefix}${p}/`)),
    );
    if (!files.length) continue;
    const description = stringField(manifest, "description");
    const version = stringField(manifest, "version");
    out.push(
      build(contents, files, prefix, join(root, name), {
        name,
        ...(description === undefined ? {} : { description }),
        ...(version === undefined ? {} : { version }),
      }),
    );
  }
  return out;
}

/** A plugin at `to` holding `files`, each at its path below `prefix`. */
function build(
  contents: Map<string, Buffer>,
  files: Array<{ path: string; sha: string }>,
  prefix: string,
  to: string,
  manifest: object,
): string {
  mkdirSync(join(to, ".claude-plugin"), { recursive: true });
  writeFileSync(
    join(to, ".claude-plugin", "plugin.json"),
    JSON.stringify(manifest, null, 2),
  );
  for (const f of files) {
    const dest = join(to, f.path.slice(prefix.length));
    mkdirSync(dirname(dest), { recursive: true });
    const data = contents.get(f.sha);
    if (data === undefined)
      throw new Error(`${f.path} is committed, but its clone has lost it`);
    writeFileSync(
      dest,
      /\.md$/i.test(f.path) ? defang(data.toString("utf8")) : data,
    );
  }
  return to;
}

/** Files read before, by the id git gives their content. */
const read = new Map<string, Buffer>();

/**
 * The files git calls `ids`, from the clone at `cwd`, by id; one it doesn't
 * have is left out. Every agent's clone holds the same ones, and each git
 * process holds up the whole daemon, so one reads all that are new, and a
 * restart reads each file once and not once for every agent. A clone is its
 * agent's to write, though, so content is kept for the others only if it hashes
 * to its id.
 */
function blobs(cwd: string, ids: string[]): Map<string, Buffer> {
  const found = new Map<string, Buffer>();
  const wanted: string[] = [];
  for (const id of new Set(ids)) {
    const kept = read.get(id);
    if (kept === undefined) wanted.push(id);
    else found.set(id, kept);
  }
  if (!wanted.length) return found;
  const out = execFileSync("git", ["cat-file", "--batch"], {
    cwd,
    input: `${wanted.join("\n")}\n`,
    maxBuffer: 256 << 20,
  });
  // For each, a line `<id> <type> <size>`, its content and a newline, or
  // `<id> missing`.
  let from = 0;
  for (const id of wanted) {
    const end = out.indexOf("\n", from);
    const size = Number(out.toString("utf8", from, end).split(" ")[2]);
    from = end + 1;
    if (!Number.isInteger(size)) continue;
    const data = out.subarray(from, from + size);
    from += size + 1;
    found.set(id, data);
    const hash = createHash(id.length === 64 ? "sha256" : "sha1")
      .update(`blob ${size}\0`)
      .update(data)
      .digest("hex");
    if (hash === id) read.set(id, Buffer.from(data));
  }
  return found;
}

/** The regular files HEAD commits under `paths`. */
function committed(
  cwd: string,
  paths: string[],
): Array<{ path: string; sha: string }> {
  let out: string;
  try {
    out = execFileSync("git", ["ls-tree", "-r", "-z", "HEAD", "--", ...paths], {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 << 20,
    });
  } catch {
    return [];
  }
  return out
    .split("\0")
    .filter(Boolean)
    .flatMap((entry) => {
      const [meta, path] = [
        entry.slice(0, entry.indexOf("\t")),
        entry.slice(entry.indexOf("\t") + 1),
      ];
      const [mode, type, sha] = meta.split(" ");
      // Regular files only: no symlinks (120000), no submodules.
      if (type !== "blob" || (mode !== "100644" && mode !== "100755"))
        return [];
      if (path.split("/").some((p) => p === ".." || p === "")) return [];
      return [{ path, sha: sha! }];
    });
}

/**
 * The frontmatter keys that describe a skill, subagent or command, and run
 * nothing. Anything else is dropped, so a key Claude Code learns later can't
 * slip through.
 */
const KEPT = new Set([
  "name",
  "description",
  "when_to_use",
  "argument-hint",
  "allowed-tools",
  "disable-model-invocation",
  "user-invocable",
  "model",
  "effort",
  "version",
  "license",
  "tools",
  "disallowedtools",
  "color",
]);

/** A markdown file with only the frontmatter keys in KEPT, and no inline shell. */
export function defang(text: string): string {
  let body = text.replace(/^\uFEFF/, "");
  let front = "";
  // Claude Code's own grammar: an opening `---` with any trailing whitespace,
  // and the frontmatter up to the next `---`, wherever it falls.
  const m = body.match(/^---\s*\n([\s\S]*?)---\s*\n?/);
  if (m) {
    const kept: string[] = [];
    let keeping = false;
    for (const line of m[1]!.split(/\r?\n/)) {
      // A key's value continues on indented lines, or list items under it.
      if (/^(\s|-)/.test(line) || line === "") {
        if (keeping) kept.push(line);
        continue;
      }
      // A plain key only: a quoted one, or any other YAML at the top level,
      // is dropped with whatever follows it.
      const key = line.match(/^([A-Za-z0-9_-]+)\s*:/)?.[1];
      keeping = key !== undefined && KEPT.has(key.toLowerCase());
      if (keeping) kept.push(line);
    }
    front = `---\n${kept.join("\n").trimEnd()}\n---\n`;
    body = body.slice(m[0].length);
  }
  // Inline shell is `!` before a backtick, on one line or many, or a fence
  // opened with ```!. No `!` stays before a backtick.
  return front + body.replace(/!+(?=`)/g, "");
}
