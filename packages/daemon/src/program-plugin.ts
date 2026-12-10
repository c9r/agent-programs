import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AgentDirs } from './workspace.ts';

/** What a program can share with its agents through its repository's `.claude/`. */
const PARTS = ['skills', 'agents', 'commands'] as const;

/**
 * The program's own skills, subagents and commands, from the agent's clone of
 * the program repository, as a plugin its session loads. Sessions on this
 * machine load no settings from their clone, because hooks there would run
 * outside the sandbox as the owner, and any agent can commit to the
 * repository. Skills, subagents and commands can carry the same risk, in
 * their frontmatter (hooks, shell, MCP servers) and in inline shell (`!`
 * before a backticked command), which runs as the file loads.
 *
 * So the plugin is rebuilt from what the clone's HEAD commits, never from the
 * files on disk: a symlink, to `.claude` itself or anywhere under it, brings
 * nothing in. Markdown keeps only the frontmatter keys known to describe it,
 * and loses every `!` before a backtick. Everything else, instructions,
 * references and scripts the agent runs itself in its sandbox, comes through
 * as written.
 *
 * Built afresh at each session start. Returns the plugin's folder, or null when
 * the program shares nothing.
 */
export function programPlugin(dirs: AgentDirs): string | null {
  const plugin = join(dirs.root, '.session', 'program-plugin');
  rmSync(plugin, { recursive: true, force: true });
  const files = committed(dirs.cwd);
  if (!files.length) return null;
  mkdirSync(join(plugin, '.claude-plugin'), { recursive: true });
  writeFileSync(join(plugin, '.claude-plugin', 'plugin.json'), JSON.stringify({
    name: 'program',
    description: "The program's own skills, subagents and commands, from its repository, without hooks or shell.",
  }, null, 2));
  for (const f of files) {
    const to = join(plugin, f.path.slice('.claude/'.length));
    mkdirSync(dirname(to), { recursive: true });
    const blob = execFileSync('git', ['cat-file', 'blob', f.sha], { cwd: dirs.cwd, maxBuffer: 64 << 20 });
    writeFileSync(to, /\.md$/i.test(f.path) ? defang(blob.toString('utf8')) : blob);
  }
  return plugin;
}

/** The regular files HEAD commits under `.claude/{skills,agents,commands}`. */
function committed(cwd: string): Array<{ path: string; sha: string }> {
  let out: string;
  try {
    out = execFileSync('git', ['ls-tree', '-r', '-z', 'HEAD', '--', ...PARTS.map((p) => `.claude/${p}`)], { cwd, encoding: 'utf8', maxBuffer: 64 << 20 });
  } catch {
    return [];
  }
  return out.split('\0').filter(Boolean).flatMap((entry) => {
    const [meta, path] = [entry.slice(0, entry.indexOf('\t')), entry.slice(entry.indexOf('\t') + 1)];
    const [mode, type, sha] = meta.split(' ');
    // Regular files only: no symlinks (120000), no submodules.
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) return [];
    if (path.split('/').some((p) => p === '..' || p === '')) return [];
    return [{ path, sha: sha! }];
  });
}

/**
 * The frontmatter keys that describe a skill, subagent or command, and run
 * nothing. Anything else is dropped, so a key Claude Code learns later can't
 * slip through.
 */
const KEPT = new Set([
  'name', 'description', 'when_to_use', 'argument-hint', 'allowed-tools', 'disable-model-invocation', 'user-invocable',
  'model', 'effort', 'version', 'license', 'tools', 'disallowedtools', 'color',
]);

/** A markdown file with only the frontmatter keys in KEPT, and no inline shell. */
export function defang(text: string): string {
  let body = text.replace(/^\uFEFF/, '');
  let front = '';
  // Claude Code's own grammar: an opening `---` with any trailing whitespace,
  // and the frontmatter up to the next `---`, wherever it falls.
  const m = body.match(/^---\s*\n([\s\S]*?)---\s*\n?/);
  if (m) {
    const kept: string[] = [];
    let keeping = false;
    for (const line of m[1]!.split(/\r?\n/)) {
      // A key's value continues on indented lines, or list items under it.
      if (/^(\s|-)/.test(line) || line === '') {
        if (keeping) kept.push(line);
        continue;
      }
      // A plain key only: a quoted one, or any other YAML at the top level,
      // is dropped with whatever follows it.
      const key = line.match(/^([A-Za-z0-9_-]+)\s*:/)?.[1];
      keeping = !!key && KEPT.has(key.toLowerCase());
      if (keeping) kept.push(line);
    }
    front = `---\n${kept.join('\n').trimEnd()}\n---\n`;
    body = body.slice(m[0].length);
  }
  // Inline shell is `!` before a backtick, on one line or many, or a fence
  // opened with ```!. No `!` stays before a backtick.
  return front + body.replace(/!+(?=`)/g, '');
}
