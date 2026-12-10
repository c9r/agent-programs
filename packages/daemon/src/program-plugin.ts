import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentDirs } from './workspace.ts';

/** What a program can share with its agents through its repository's `.claude/`. */
const PARTS = ['skills', 'agents', 'commands'] as const;

/**
 * The program's own skills, subagents and commands, from the agent's clone of
 * the program repository, as a plugin its session loads. Sessions on this
 * machine load no settings from their clone, because hooks there would run
 * outside the sandbox as the owner and any agent can commit to the
 * repository. Skills and commands can carry the same risk, in hooks or shell
 * declared in their frontmatter and in inline shell (`!` followed by a
 * backticked command), which runs as the file loads. So the plugin is a copy
 * with those taken out, and with symlinks left behind, since they could point
 * anywhere. Everything else in them, instructions, references and scripts the
 * agent runs itself in its sandbox, comes through as written.
 *
 * Built afresh at each session start, from the clone as it stands. Returns the
 * plugin's folder, or null when the program shares nothing.
 */
export function programPlugin(dirs: AgentDirs): string | null {
  const source = join(dirs.cwd, '.claude');
  const plugin = join(dirs.root, '.session', 'program-plugin');
  rmSync(plugin, { recursive: true, force: true });
  const parts = PARTS.filter((p) => isDir(join(source, p)));
  if (!parts.length) return null;
  mkdirSync(join(plugin, '.claude-plugin'), { recursive: true });
  writeFileSync(join(plugin, '.claude-plugin', 'plugin.json'), JSON.stringify({
    name: 'program',
    description: "The program's own skills, subagents and commands, from its repository, without hooks or shell.",
  }, null, 2));
  for (const p of parts) copy(join(source, p), join(plugin, p));
  return plugin;
}

function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function copy(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    const st = lstatSync(src);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) copy(src, join(to, name));
    else if (st.isFile()) writeFileSync(join(to, name), name.endsWith('.md') ? defang(readFileSync(src, 'utf8')) : readFileSync(src));
  }
}

/** Frontmatter keys that run something when the file loads. */
const RUNS = /^(hooks|shell)\s*:/;

/** A markdown file without the frontmatter keys or inline shell that would run outside the sandbox. */
export function defang(text: string): string {
  let body = text;
  let front = '';
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/);
  if (m) {
    const kept: string[] = [];
    let dropping = false;
    for (const line of m[1]!.split(/\r?\n/)) {
      if (RUNS.test(line)) { dropping = true; continue; }
      // A key's value continues on indented lines, or list items under it.
      if (dropping && /^(\s|-)/.test(line)) continue;
      dropping = false;
      kept.push(line);
    }
    front = `---\n${kept.join('\n')}\n---\n`;
    body = text.slice(m[0].length);
  }
  // Inline shell, `!` followed by a backticked command, becomes a plain code span.
  return front + body.replace(/!(`[^`\n]+`)/g, '$1');
}
