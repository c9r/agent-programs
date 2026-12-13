#!/usr/bin/env node
// The reference engine: SQLite itself, through node:sqlite, behind the runner's
// line protocol. It checks the runner: as `sqlite` it should pass nearly every
// record. It is never given to the agents.
import { DatabaseSync } from "node:sqlite";
import { createInterface } from "node:readline";

const db = new DatabaseSync(":memory:");
for await (const line of createInterface({ input: process.stdin })) {
  let answer: unknown;
  try {
    const { sql } = JSON.parse(line) as { sql: string };
    const stmt = db.prepare(sql);
    // Rows by position: a query may name two columns alike. Integers as BigInt,
    // then as JSON numbers when they fit and as decimal strings when they
    // don't.
    stmt.setReturnArrays(true);
    stmt.setReadBigInts(true);
    const rows = stmt.columns().length
      ? (stmt.all() as unknown as unknown[][])
      : (stmt.run(), []);
    const json = rows.map((r) =>
      r.map((v) =>
        typeof v === "bigint"
          ? v >= BigInt(Number.MIN_SAFE_INTEGER) &&
            v <= BigInt(Number.MAX_SAFE_INTEGER)
            ? Number(v)
            : v.toString()
          : v,
      ),
    );
    answer = { ok: true, rows: json };
  } catch (err) {
    answer = { ok: false, error: String((err as Error).message ?? err) };
  }
  process.stdout.write(JSON.stringify(answer) + "\n");
}
