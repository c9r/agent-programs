// The owner's own plugins reach the agents chosen for them, as copies inside
// each agent's session folder, without hooks or servers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Agent } from '../../packages/shared/src/index.ts';
import { ownerPlugins, pluginsFor } from '../../packages/daemon/src/program-plugin.ts';

test('owner plugins go to the chosen projects, copied without hooks', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'ap-plugins-'));
  try {
    const plugin = join(tmp, 'cache', 'backend', 'v2');
    mkdirSync(join(plugin, '.claude-plugin'), { recursive: true });
    writeFileSync(join(plugin, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'backend', description: 'b', hooks: './hooks/hooks.json' }));
    mkdirSync(join(plugin, 'skills', 'backend-d1', 'references'), { recursive: true });
    writeFileSync(join(plugin, 'skills', 'backend-d1', 'SKILL.md'), '---\nname: backend-d1\n---\nD1.');
    writeFileSync(join(plugin, 'skills', 'backend-d1', 'references', 'x.md'), 'ref');
    mkdirSync(join(plugin, 'hooks'));
    writeFileSync(join(plugin, 'hooks', 'hooks.json'), '{}');
    const installed = join(tmp, 'installed.json');
    writeFileSync(installed, JSON.stringify({ plugins: { 'backend@m': [{ installPath: plugin }] } }));

    const agent = (project: string | null) => ({ project } as Agent);
    const chosen = [{ plugin: 'backend@m', projects: ['platform'] }];
    assert.deepEqual(pluginsFor(agent('platform'), chosen, installed), [plugin]);
    assert.deepEqual(pluginsFor(agent('design'), chosen, installed), []);
    assert.deepEqual(pluginsFor(agent(null), chosen, installed), [], 'the program lead has no project');
    assert.deepEqual(pluginsFor(agent(null), [{ plugin: 'backend@m' }], installed), [plugin], 'no projects: every agent');
    assert.deepEqual(pluginsFor(agent('platform'), [{ plugin: 'missing@m' }], installed), [], 'not installed: left out');

    const root = join(tmp, 'agent');
    mkdirSync(join(root, '.session'), { recursive: true });
    const [copy] = ownerPlugins({ root } as any, [plugin]);
    assert.ok(copy!.startsWith(join(root, '.session')));
    assert.equal(readFileSync(join(copy!, 'skills', 'backend-d1', 'references', 'x.md'), 'utf8'), 'ref');
    assert.ok(!existsSync(join(copy!, 'hooks')), 'no hooks folder');
    assert.equal(JSON.parse(readFileSync(join(copy!, '.claude-plugin', 'plugin.json'), 'utf8')).hooks, undefined, 'no hooks in the manifest');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
