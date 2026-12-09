#!/usr/bin/env node
// Serves a recorded run to the UI, read-only, as the live daemon would: all at
// once, or replayed in time at some speed so the UI can be watched as it was.
//   node packages/daemon/src/replay.ts fixtures/runs/<run>.jsonl [--speed 10] [--port 7703]
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { apply, emptyState, type ProgramEvent, type ProgramState } from '@ap/shared';
import { listen, ownerApp, type ReadSource } from './http.ts';

class Replay implements ReadSource {
  readonly state: ProgramState = emptyState();
  private released: ProgramEvent[] = [];
  private readonly listeners = new Set<(e: ProgramEvent) => void>();

  release(e: ProgramEvent): void {
    this.released.push(e);
    apply(this.state, e);
    for (const l of this.listeners) l(e);
  }
  events(after = 0): ProgramEvent[] { return this.released.filter((e) => e.seq > after); }
  subscribe(l: (e: ProgramEvent) => void): () => void { this.listeners.add(l); return () => this.listeners.delete(l); }
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  speed: { type: 'string', default: '0' }, port: { type: 'string', default: '7703' }, root: { type: 'string' },
} });
const file = positionals[0];
if (!file) throw new Error('usage: replay.ts <run.jsonl> [--speed N] [--port N] [--root DIR]');
const events: ProgramEvent[] = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const summaryFile = file.replace(/\.jsonl$/, '.summary.json');
const root = values.root ?? (existsSync(summaryFile) ? JSON.parse(readFileSync(summaryFile, 'utf8')).root : '');
const replay = new Replay();
const speed = Number(values.speed);
if (speed > 0) {
  const t0 = Date.parse(events[0]!.ts);
  for (const e of events) setTimeout(() => replay.release(e), (Date.parse(e.ts) - t0) / speed);
} else {
  for (const e of events) replay.release(e);
}
const owner = ownerApp(replay, root, null, null);
const server = await listen(owner.app, Number(values.port));
console.log(`replaying ${file} (${events.length} events${speed > 0 ? `, ${speed}x` : ''}) at http://127.0.0.1:${server.port}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { owner.close(); process.exit(0); });
