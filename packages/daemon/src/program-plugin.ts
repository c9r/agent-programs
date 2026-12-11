import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import type { Agent, OwnerPlugin } from '@ap/shared';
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

/**
 * The folders of the owner's plugins an agent gets: those for every agent, and
 * those for its project. An installed id resolves through the owner's Claude
 * Code to its current version; one that isn't installed is left out.
 */
export function pluginsFor(agent: Agent, plugins: OwnerPlugin[] = [], installed = join(homedir(), '.claude', 'plugins', 'installed_plugins.json')): string[] {
  let records: Record<string, Array<{ installPath?: string }>> = {};
  try { records = JSON.parse(readFileSync(installed, 'utf8')).plugins ?? {}; } catch { /* nothing installed */ }
  return plugins
    .filter((p) => !p.projects || (agent.project !== null && p.projects.includes(agent.project)))
    .map((p) => isAbsolute(p.plugin) ? p.plugin : records[p.plugin]?.[0]?.installPath)
    .filter((d): d is string => !!d && existsSync(join(d, '.claude-plugin', 'plugin.json')));
}

/**
 * Copies of the owner's plugins into the agent's session folder, where its
 * sandbox can read their references: the manifest, skills, subagents and
 * commands, without hooks or servers, which would run outside the sandbox.
 * The owner chose them, but the boundary is the platform's either way.
 */
export function ownerPlugins(dirs: AgentDirs, sources: string[] = []): string[] {
  const root = join(dirs.root, '.session', 'owner-plugins');
  rmSync(root, { recursive: true, force: true });
  return sources.map((src) => {
    const manifest = JSON.parse(readFileSync(join(src, '.claude-plugin', 'plugin.json'), 'utf8'));
    const to = join(root, basename(dirname(src)) + '-' + basename(src));
    mkdirSync(join(to, '.claude-plugin'), { recursive: true });
    writeFileSync(join(to, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: manifest.name, description: manifest.description, version: manifest.version }, null, 2));
    for (const part of PARTS) if (existsSync(join(src, part))) cpSync(join(src, part), join(to, part), { recursive: true, dereference: true });
    return to;
  });
}
