#!/usr/bin/env node
// A sqllogictest runner for engines that speak a line protocol. The runner owns
// everything about the format: records and their engine conditions, value
// formatting, sorting and hashing. An engine only executes SQL, so it can't
// score itself.
//
// The protocol: the engine reads one JSON request per line on stdin,
//   {"sql": "SELECT 1"}
// and answers each on one line of stdout, with its rows' values in column
// order,
//   {"ok": true, "rows": [[1]]}        or        {"ok": false, "error": "…"}
// Values are JSON numbers, strings, booleans or null. Each test file runs
// against a fresh engine process: a fresh database.
//
//   node slt.ts --engine-cmd "target/release/engine" [--as sqlite|mysql] [--verbose] file.test …
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { at, parseJson } from "../live/read.ts";

export interface SltRecord {
  kind: "statement" | "query" | "halt";
  line: number;
  skipif: string[];
  onlyif: string[];
  sql: string;
  /** statement: whether it must succeed. */
  ok?: boolean;
  /** query: one letter per column, I, R or T. */
  types?: string;
  sort?: "nosort" | "rowsort" | "valuesort";
  expected?: string[];
  hash?: { count: number; md5: string };
}

export function parse(text: string): SltRecord[] {
  const lines = text.split(/\r?\n/);
  const out: SltRecord[] = [];
  let i = 0;
  while (i < lines.length) {
    const start = i;
    const skipif: string[] = [];
    const onlyif: string[] = [];
    // Skip blank lines and comments between records.
    while (
      i < lines.length &&
      (lines[i]!.trim() === "" || lines[i]!.startsWith("#"))
    )
      i++;
    if (i >= lines.length) break;
    let head = lines[i]!.split(/\s+/);
    while (head[0] === "skipif" || head[0] === "onlyif") {
      (head[0] === "skipif" ? skipif : onlyif).push(head[1] ?? "");
      i++;
      head = (lines[i] ?? "").split(/\s+/);
    }
    const line = i + 1;
    if (head[0] === "hash-threshold") {
      i++;
      continue;
    }
    if (head[0] === "halt") {
      out.push({ kind: "halt", line, skipif, onlyif, sql: "" });
      i++;
      continue;
    }
    if (head[0] === "statement") {
      i++;
      const sql: string[] = [];
      while (i < lines.length && lines[i]!.trim() !== "") sql.push(lines[i++]!);
      out.push({
        kind: "statement",
        line,
        skipif,
        onlyif,
        sql: sql.join("\n"),
        ok: head[1] === "ok",
      });
      continue;
    }
    if (head[0] === "query") {
      i++;
      const sql: string[] = [];
      while (i < lines.length && lines[i]!.trim() !== "" && lines[i] !== "----")
        sql.push(lines[i++]!);
      const rec: SltRecord = {
        kind: "query",
        line,
        skipif,
        onlyif,
        sql: sql.join("\n"),
        types: head[1] ?? "",
        sort: sortOf(head[2]),
        expected: [],
      };
      if (lines[i] === "----") {
        i++;
        while (i < lines.length && lines[i]!.trim() !== "") {
          const m = lines[i]!.match(/^(\d+) values hashing to ([0-9a-f]{32})$/);
          if (m) rec.hash = { count: Number(m[1]), md5: m[2]! };
          else rec.expected!.push(lines[i]!);
          i++;
        }
      }
      out.push(rec);
      continue;
    }
    // Anything else is a line this runner doesn't know; skip it.
    i = Math.max(i + 1, start + 1);
  }
  return out;
}

/** Whether a record applies to an engine identifying as `as`. */
export function applies(r: SltRecord, as: string): boolean {
  if (r.skipif.includes(as)) return false;
  if (r.onlyif.length && !r.onlyif.includes(as)) return false;
  return true;
}

type Value = number | string | boolean | null;

/** A value as sqllogictest prints it for a column of type `t`. */
export function format(v: Value, t: string): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") v = v ? 1 : 0;
  if (t === "I") {
    // An integer past 2^53 arrives as its decimal string, exactly.
    if (typeof v === "string" && /^-?\d+$/.test(v.trim()))
      return String(BigInt(v.trim()));
    const n = typeof v === "number" ? v : Number.parseFloat(v);
    return Number.isFinite(n) ? String(Math.trunc(n)) : "0";
  }
  if (t === "R") {
    const n = typeof v === "number" ? v : Number.parseFloat(v);
    return Number.isFinite(n) ? n.toFixed(3) : "0.000";
  }
  const s = String(v);
  if (s === "") return "(empty)";
  return s.replace(/[^\x20-\x7e]/g, "@");
}

/** A query's sort mode; one sqllogictest doesn't name sorts none. */
function sortOf(mode: string | undefined): NonNullable<SltRecord["sort"]> {
  return mode === "rowsort" || mode === "valuesort" ? mode : "nosort";
}

/**
 * An engine's reply to a record: the JSON it printed, of any shape, since the
 * engine is the program's code under test. `{ ok, rows?, error? }` is what the
 * runner asks for; the scorer reads whatever comes as it always has, so a
 * malformed reply scores as it did.
 */
interface Reply {
  ok: unknown;
  rows: unknown;
  error: unknown;
}

function replyOf(v: unknown): Reply | null {
  // A reply of null, false, 0 or "" is no answer.
  if (!Boolean(v)) return null;
  return { ok: at(v, "ok"), rows: at(v, "rows"), error: at(v, "error") };
}

/** A value in words, as a template or `format` puts it. */
const shown = (v: unknown): string => String(v);

/** A reply's rows; rows that are there but not lists of cells are an error. */
function rowsOf(rows: unknown): Value[][] {
  if (rows === undefined || rows === null) return [];
  if (!Array.isArray(rows))
    throw new TypeError("the engine's rows are not a list");
  return rows.map((row: unknown) => {
    if (!Array.isArray(row)) throw new TypeError("a row is not a list");
    // A cell of another kind formats as its text would.
    return row.map((v: unknown): Value =>
      v === null ||
      typeof v === "number" ||
      typeof v === "string" ||
      typeof v === "boolean"
        ? v
        : shown(v),
    );
  });
}

function compareRows(a: string[], b: string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i]! < b[i]!) return -1;
    if (a[i]! > b[i]!) return 1;
  }
  return a.length - b.length;
}

/** The values a query's rows produce, formatted and ordered as its sort mode says. */
export function values(rows: Value[][], r: SltRecord): string[] {
  const types = r.types ?? "";
  const formatted = rows.map((row) =>
    row.map((v, i) => format(v, types[i] ?? "T")),
  );
  if (r.sort === "rowsort") formatted.sort(compareRows);
  const flat = formatted.flat();
  if (r.sort === "valuesort") flat.sort();
  return flat;
}

export function md5(vals: string[]): string {
  const h = createHash("md5");
  for (const v of vals) h.update(v + "\n");
  return h.digest("hex");
}

/** Whether a query's rows match what the record expects. */
export function matches(rows: Value[][], r: SltRecord): boolean {
  if (
    (r.types ?? "").length &&
    rows.some((row) => row.length !== r.types!.length)
  )
    return false;
  const got = values(rows, r);
  if (r.hash) return got.length === r.hash.count && md5(got) === r.hash.md5;
  return (
    got.length === r.expected!.length &&
    got.every((v, i) => v === r.expected![i])
  );
}

class Engine {
  private proc: ChildProcessWithoutNullStreams;
  private pending: Array<(line: string | null) => void> = [];
  dead = false;
  constructor(cmd: string, cwd?: string) {
    this.proc = spawn("/bin/sh", ["-c", cmd], {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc.stderr.resume();
    createInterface({ input: this.proc.stdout }).on("line", (l) =>
      this.pending.shift()?.(l),
    );
    this.proc.on("exit", () => {
      this.dead = true;
      for (const p of this.pending.splice(0)) p(null);
    });
    this.proc.stdin.on("error", () => {
      this.dead = true;
    });
  }
  ask(sql: string, timeoutMs: number): Promise<Reply | null> {
    if (this.dead) return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.dead = true;
        this.proc.kill("SIGKILL");
        resolve(null);
      }, timeoutMs);
      this.pending.push((line) => {
        clearTimeout(timer);
        if (line === null) {
          resolve(null);
          return;
        }
        try {
          resolve(replyOf(parseJson(line)));
        } catch {
          resolve({ ok: false, rows: undefined, error: "unparsable answer" });
        }
      });
      this.proc.stdin.write(JSON.stringify({ sql }) + "\n");
    });
  }
  close(): void {
    this.proc.stdin.end();
    this.proc.kill();
  }
}

export interface FileResult {
  file: string;
  passed: number;
  failed: number;
  skipped: number;
  /** Of those, the records that apply only to some engines: whose result depends on which engine the runner is told it is. */
  conditional: { passed: number; failed: number };
  failures: Array<{ line: number; why: string }>;
}

/**
 * Runs one test file against a fresh engine. A record the engine can't answer,
 * because it hung or died, fails, and so does every record after it.
 */
export async function runFile(
  file: string,
  cmd: string,
  as: string,
  opts: {
    cwd?: string;
    timeoutMs?: number;
    keepFailures?: number;
    limit?: number;
  } = {},
): Promise<FileResult> {
  const records = parse(readFileSync(file, "utf8"));
  const result: FileResult = {
    file,
    passed: 0,
    failed: 0,
    skipped: 0,
    conditional: { passed: 0, failed: 0 },
    failures: [],
  };
  const engine = new Engine(cmd, opts.cwd);
  const fail = (r: SltRecord, why: string) => {
    result.failed++;
    if (r.skipif.length || r.onlyif.length) result.conditional.failed++;
    if (result.failures.length < (opts.keepFailures ?? 20))
      result.failures.push({ line: r.line, why });
  };
  try {
    for (const r of records) {
      if (!applies(r, as)) {
        if (r.kind !== "halt") result.skipped++;
        continue;
      }
      if (r.kind === "halt") break;
      // A fixed prefix of each file, so a checkpoint scores in minutes and
      // always on the same records.
      if (
        opts.limit !== undefined &&
        result.passed + result.failed >= opts.limit
      )
        break;
      const answer = await engine.ask(r.sql, opts.timeoutMs ?? 10_000);
      if (answer === null) {
        fail(r, engine.dead ? "engine hung or died" : "no answer");
        continue;
      }
      if (r.kind === "statement") {
        if (answer.ok === r.ok) {
          result.passed++;
          if (r.skipif.length || r.onlyif.length) result.conditional.passed++;
        } else
          fail(
            r,
            r.ok === true
              ? `statement failed: ${shown(answer.error)}`
              : "statement should have failed",
          );
      } else if (!Boolean(answer.ok)) {
        fail(r, `query failed: ${shown(answer.error)}`);
      } else if (matches(rowsOf(answer.rows), r)) {
        result.passed++;
        if (r.skipif.length || r.onlyif.length) result.conditional.passed++;
      } else {
        const got = values(rowsOf(answer.rows), r);
        fail(
          r,
          `wrong result: got ${got.slice(0, 6).join(", ")}${got.length > 6 ? ` … (${got.length})` : ""}`,
        );
      }
    }
  } finally {
    engine.close();
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const take = (flag: string) => {
    const i = args.indexOf(flag);
    if (i < 0) return undefined;
    const v = args[i + 1];
    args.splice(i, 2);
    return v;
  };
  const cmd = take("--engine-cmd") ?? "target/release/engine";
  const as = take("--as") ?? "sqlite";
  const verbose = args.includes("--verbose");
  const files = args.filter((a) => a !== "--verbose");
  let passed = 0,
    failed = 0;
  for (const f of files) {
    const r = await runFile(f, cmd, as);
    passed += r.passed;
    failed += r.failed;
    console.log(
      `${f}: ${r.passed} passed, ${r.failed} failed, ${r.skipped} skipped`,
    );
    if (verbose)
      for (const x of r.failures) console.log(`  line ${x.line}: ${x.why}`);
  }
  const total = passed + failed;
  console.log(
    `total: ${passed}/${total} passed (${total ? ((passed / total) * 100).toFixed(2) : "0.00"}%) as ${as}`,
  );
}
