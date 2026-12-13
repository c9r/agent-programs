import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Agent, RepoView, TranscriptEntry } from "@ap/shared";
import { arrayOf, field, isRecord, parseJson, stringField } from "./json.ts";
import { keptTranscripts } from "./transcripts.ts";

export type { RepoView, TranscriptEntry };

/** Where Claude Code keeps a session's transcript: its folder is the working directory with every other character a dash. */
export function transcriptPath(cwd: string, sessionId: string): string {
  return join(
    homedir(),
    ".claude",
    "projects",
    cwd.replace(/[^A-Za-z0-9]/g, "-"),
    `${sessionId}.jsonl`,
  );
}

/**
 * A session that enters a git worktree is filed under the worktree's folder,
 * which starts with the working directory's, so look there too.
 */
function findTranscript(cwd: string, sessionId: string): string | null {
  const direct = transcriptPath(cwd, sessionId);
  if (existsSync(direct)) return direct;
  const projects = join(homedir(), ".claude", "projects");
  const prefix = cwd.replace(/[^A-Za-z0-9]/g, "-");
  for (const dir of readdirSync(projects)) {
    if (!dir.startsWith(prefix)) continue;
    const file = join(projects, dir, `${sessionId}.jsonl`);
    if (existsSync(file)) return file;
  }
  return null;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content))
    return content
      .map((c: unknown) =>
        typeof c === "string" ? c : (stringField(c, "text") ?? ""),
      )
      .filter((t) => t !== "")
      .join("\n");
  return "";
}

// Transcripts already read, by file, kept while the file's size and time are
// unchanged: the owner's pages read a live agent's transcript on every render.
const read = new Map<string, { stamp: string; entries: TranscriptEntry[] }>();

/**
 * A local agent's transcript, read from Claude Code's own record of the
 * session. The event log never holds transcripts; this is the owner's window
 * into one.
 */
export function transcript(root: string, agent: Agent): TranscriptEntry[] {
  if (
    agent.sessionId === null ||
    agent.backend === "cloud" ||
    agent.backend === "scripted"
  )
    return [];
  // Claude Code's own file while it has one, which is current to the moment;
  // the platform's copy once Claude Code has cleaned it up.
  const kept = join(
    keptTranscripts(root, agent.name),
    `${agent.sessionId}.jsonl`,
  );
  const file =
    findTranscript(
      join(root, "agents", agent.name, "program"),
      agent.sessionId,
    ) ?? (existsSync(kept) ? kept : null);
  if (file === null) return [];
  const st = statSync(file);
  const stamp = `${st.size}:${st.mtimeMs}`;
  const known = read.get(file);
  if (known?.stamp === stamp) return known.entries;
  const entries = parseTranscript(file);
  read.set(file, { stamp, entries });
  return entries;
}

function parseTranscript(file: string): TranscriptEntry[] {
  const out: TranscriptEntry[] = [];
  const tools = new Map<string, Extract<TranscriptEntry, { kind: "tool" }>>();
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line) continue;
    const d = parseJson(line);
    if (!isRecord(d)) continue;
    const ts = stringField(d, "timestamp") ?? "";
    const content = field(d.message, "content");
    const parts = arrayOf(content);
    if (d.type === "user" && d.isSidechain !== true) {
      if (parts !== undefined) {
        for (const c of parts) {
          const type = field(c, "type");
          if (type === "tool_result") {
            const id = stringField(c, "tool_use_id");
            const t = id === undefined ? undefined : tools.get(id);
            if (t) {
              t.result = textOf(field(c, "content")).slice(0, 4000);
              t.isError = field(c, "is_error") === true;
            }
          } else if (type === "text") {
            const text = stringField(c, "text") ?? "";
            out.push({ kind: "user", ts, text, from: classify(text) });
          }
        }
      } else if (typeof content === "string") {
        out.push({ kind: "user", ts, text: content, from: classify(content) });
      }
    } else if (
      d.type === "assistant" &&
      d.isSidechain !== true &&
      parts !== undefined
    ) {
      for (const c of parts) {
        const type = field(c, "type");
        const text = stringField(c, "text");
        if (type === "text" && text !== undefined && text.trim() !== "")
          out.push({ kind: "assistant", ts, text });
        if (type === "tool_use") {
          const t: Extract<TranscriptEntry, { kind: "tool" }> = {
            kind: "tool",
            ts,
            name: stringField(c, "name") ?? "",
            input: JSON.stringify(field(c, "input")),
            result: null,
            isError: false,
          };
          const id = stringField(c, "id");
          if (id !== undefined) tools.set(id, t);
          out.push(t);
        }
      }
    }
  }
  return out;
}

function classify(text: string): "person" | "plugin" | "goal" | "system" {
  if (/^The program-mod plugin sent a message|^Message from /.test(text))
    return "plugin";
  if (
    /<command-name>\/goal|Stop hook feedback|session-scoped Stop hook/.test(
      text,
    )
  )
    return "goal";
  if (/^<|^Caveat:|^\[Request interrupted/.test(text)) return "system";
  return "person";
}

/** A bare repository's branches against main, and main's recent history. */
export function repoView(root: string, name: string): RepoView | null {
  const dir = join(root, "repos", `${name}.git`);
  if (!existsSync(dir)) return null;
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1" },
    }).trim();
  // One pass for every branch's distance from main (git 2.41+), rather than a
  // rev-list per branch, which took seconds on a program with hundreds.
  const refs = git(
    "for-each-ref",
    "--format=%(refname:short)%09%(objectname)%09%(subject)%09%(authorname)%09%(authordate:iso-strict)%09%(ahead-behind:main)",
    "refs/heads",
  );
  const branches = refs
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [
        branch = "",
        sha = "",
        subject = "",
        author = "",
        date = "",
        distance = "",
      ] = l.split("\t");
      const [a = 0, b = 0] = distance.split(" ").map(Number);
      return {
        name: branch,
        sha,
        subject,
        author,
        date,
        ahead: branch === "main" ? 0 : a,
        behind: branch === "main" ? 0 : b,
      };
    });
  const log = git(
    "log",
    "--first-parent",
    "-n",
    "40",
    "--format=%H%x09%s%x09%an%x09%aI%x09%P",
    "main",
  );
  const main = log
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [sha = "", subject = "", author = "", date = "", parents = ""] =
        l.split("\t");
      return {
        sha,
        subject,
        author,
        date,
        parents: parents.split(" ").filter(Boolean),
      };
    });
  return { name, branches, main };
}

/** The program repository and the deliverables, by name. */
export function repoNames(root: string): string[] {
  const dir = join(root, "repos");
  if (!existsSync(dir)) return [];
  return execFileSync("ls", [dir], { encoding: "utf8" })
    .split("\n")
    .filter((f) => f.endsWith(".git"))
    .map((f) => f.slice(0, -4))
    .sort((a, b) =>
      a === "program" ? -1 : b === "program" ? 1 : a.localeCompare(b),
    );
}

/** A file on a repository's main, such as the program's charter. */
export function repoFile(
  root: string,
  name: string,
  path: string,
): string | null {
  const dir = join(root, "repos", `${name}.git`);
  if (!existsSync(dir) || path.includes("..")) return null;
  try {
    return execFileSync("git", ["show", `main:${path}`], {
      cwd: dir,
      encoding: "utf8",
    });
  } catch {
    return null;
  }
}
