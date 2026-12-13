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
    const request: unknown = JSON.parse(line);
    const sql =
      typeof request === "object" && request !== null && "sql" in request
        ? request.sql
        : undefined;
    if (typeof sql !== "string") throw new TypeError("the request has no sql");
    const stmt = db.prepare(sql);
    // Rows by position: a query may name two columns alike. Integers as BigInt,
    // then as JSON numbers when they fit and as decimal strings when they
    // don't. Its types say a row is a record by column name; returning arrays,
    // a row's values in order are the array itself.
    stmt.setReturnArrays(true);
    stmt.setReadBigInts(true);
    const rows = stmt.columns().length
      ? stmt.all().map((r) => Object.values(r))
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
    const message =
      typeof err === "object" && err !== null && "message" in err
        ? err.message
        : undefined;
    answer = { ok: false, error: String(message ?? err) };
  }
  process.stdout.write(JSON.stringify(answer) + "\n");
}
