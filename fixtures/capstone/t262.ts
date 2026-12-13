#!/usr/bin/env node
// A test262 runner for engines that speak a line protocol. The runner owns the
// suite's rules: each test's metadata, the harness files it includes, strict
// mode, negative and async expectations. An engine only runs scripts, so it
// can't score itself.
//
// The protocol: the engine reads one JSON request per line on stdin,
//   {"source": "<script>", "strict": false}
// runs the script in a fresh realm with a global `print(value)` that records
// output, and answers on one line of stdout:
//   {"ok": true, "printed": ["..."]}
// or, when the script throws, or fails to parse, without catching it:
//   {"ok": false, "error": {"name": "TypeError", "message": "…", "phase": "parse" | "runtime"}, "printed": [...]}
//
//   node t262.ts --engine-cmd target/release/engine [--verbose] <test files or folders>…
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { at, parseJson } from "../live/read.ts";

/** The suite's root, with `harness/` and `test/`: TEST262 in the environment, or the capstone's copy. */
export const TEST262 =
  process.env.TEST262 ??
  join(process.env.HOME ?? "", ".agent-programs", "capstone", "test262");

export interface Meta {
  includes: string[];
  flags: string[];
  features: string[];
  negative?: { phase: string; type: string } | undefined;
}

/** A test's YAML front matter, read for the few keys the runner needs. */
export function meta(src: string): Meta {
  const block = src.match(/\/\*---([\s\S]*?)---\*\//)?.[1] ?? "";
  const list = (key: string): string[] => {
    const inline = block.match(new RegExp(`^${key}:\\s*\\[([^\\]]*)\\]`, "m"));
    if (inline)
      return inline[1]!
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    const lines = block.match(
      new RegExp(`^${key}:\\s*\\n((?:\\s+-\\s*.+\\n?)+)`, "m"),
    );
    return lines
      ? lines[1]!
          .split("\n")
          .map((l) => l.replace(/^\s*-\s*/, "").trim())
          .filter(Boolean)
      : [];
  };
  const neg =
    block.match(/^negative:\s*\n\s+phase:\s*(\S+)\s*\n\s+type:\s*(\S+)/m) ??
    block.match(/^negative:\s*\n\s+type:\s*(\S+)\s*\n\s+phase:\s*(\S+)/m);
  let negative: Meta["negative"];
  if (neg)
    negative = /phase/.test(neg[0].split("\n")[1]!)
      ? { phase: neg[1]!, type: neg[2]! }
      : { phase: neg[2]!, type: neg[1]! };
  return {
    includes: list("includes"),
    flags: list("flags"),
    features: list("features"),
    negative,
  };
}

/** Tests the capstone leaves out: they need host hooks, modules or Intl, which aren't the engine's to build here. */
export function inScope(path: string, src: string, m: Meta): boolean {
  if (/\/(intl402|staging)\//.test(path)) return false;
  if (m.flags.includes("module") || m.flags.includes("CanBlockIsTrue"))
    return false;
  if (/\$262\.|\bIsHTMLDDA\b/.test(src)) return false;
  if (
    m.features.some((f) =>
      [
        "cross-realm",
        "host-gc-required",
        "SharedArrayBuffer",
        "Atomics",
        "IsHTMLDDA",
      ].includes(f),
    )
  )
    return false;
  return true;
}

const harness = new Map<string, string>();
function include(name: string): string {
  if (!harness.has(name))
    harness.set(name, readFileSync(join(TEST262, "harness", name), "utf8"));
  return harness.get(name)!;
}

/**
 * The modes a test runs in, as test262's rules say: once in strict mode for
 * `onlyStrict`, once sloppy for `noStrict` and `raw`, and otherwise both,
 * where it passes only if it passes in each.
 */
export function modes(m: Meta): boolean[] {
  if (m.flags.includes("raw") || m.flags.includes("noStrict")) return [false];
  if (m.flags.includes("onlyStrict")) return [true];
  return [false, true];
}

/** The script the engine runs in one mode: the harness the test needs, then the test, as test262's rules say. */
export function compose(
  src: string,
  m: Meta,
  strict: boolean,
): { source: string; strict: boolean } {
  if (m.flags.includes("raw")) return { source: src, strict: false };
  const parts = [
    "assert.js",
    "sta.js",
    ...(m.flags.includes("async") ? ["doneprintHandle.js"] : []),
    ...m.includes,
  ].map(include);
  return {
    source: (strict ? '"use strict";\n' : "") + parts.join("\n") + "\n" + src,
    strict,
  };
}

/**
 * An engine's answer: the JSON it printed for a test, of any shape, since the
 * engine is the program's code under test. `{ ok, printed?, error?: { name,
 * message } }` is what the runner asks for; the scorer reads whatever comes by
 * JavaScript's truthiness, as it always has, so a malformed answer scores as
 * it did.
 */
type Answer = unknown;

/** What an answer printed; a `printed` that is there but no list is an error. */
function printedOf(a: Answer): unknown[] {
  const printed = at(a, "printed") ?? [];
  if (!Array.isArray(printed))
    throw new TypeError("the engine's printed output is not a list");
  return printed;
}

/** Whether an engine's answer passes the test. */
export function passes(m: Meta, a: Answer): boolean {
  const ok = Boolean(at(a, "ok"));
  if (m.negative) return !ok && at(a, "error", "name") === m.negative.type;
  if (!ok) return false;
  if (m.flags.includes("async"))
    return printedOf(a).some((p) =>
      String(p).startsWith("Test262:AsyncTestComplete"),
    );
  return true;
}

/** A value of an answer, in words, as a template would put it. */
const shown = (v: unknown): string => String(v);

class Engine {
  private proc: ChildProcessWithoutNullStreams;
  private waiting: ((line: string | null) => void) | null = null;
  dead = false;
  constructor(cmd: string) {
    this.proc = spawn("/bin/sh", ["-c", cmd], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc.stderr.resume();
    createInterface({ input: this.proc.stdout }).on("line", (l) => {
      const w = this.waiting;
      this.waiting = null;
      w?.(l);
    });
    this.proc.on("exit", () => {
      this.dead = true;
      const w = this.waiting;
      this.waiting = null;
      w?.(null);
    });
    this.proc.stdin.on("error", () => {
      this.dead = true;
    });
  }
  run(
    source: string,
    strict: boolean,
    timeoutMs: number,
  ): Promise<Answer | null> {
    if (this.dead) return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.dead = true;
        this.proc.kill("SIGKILL");
        resolve(null);
      }, timeoutMs);
      this.waiting = (line) => {
        clearTimeout(timer);
        if (line === null) {
          resolve(null);
          return;
        }
        try {
          resolve(parseJson(line));
        } catch {
          resolve({ ok: false, error: { name: "unparsable answer" } });
        }
      };
      this.proc.stdin.write(JSON.stringify({ source, strict }) + "\n");
    });
  }
  close(): void {
    this.proc.stdin.end();
    this.proc.kill();
  }
}

export function testsUnder(path: string): string[] {
  if (!statSync(path).isDirectory())
    return path.endsWith(".js") && !path.includes("_FIXTURE") ? [path] : [];
  return readdirSync(path)
    .sort()
    .flatMap((n) => testsUnder(join(path, n)));
}

export interface RunResult {
  passed: number;
  failed: number;
  outOfScope: number;
  /** The tests that expect a script to run, not to fail: an engine can't pass these by refusing everything. */
  positive: { passed: number; total: number };
  failures: Array<{ file: string; why: string }>;
}

/**
 * Runs tests through one engine process, each in a fresh realm, restarting the
 * engine whenever it dies or hangs: a crash fails one test, not the rest.
 */
export async function runTests(
  files: string[],
  cmd: string,
  opts: { timeoutMs?: number; keepFailures?: number } = {},
): Promise<RunResult> {
  const out: RunResult = {
    passed: 0,
    failed: 0,
    outOfScope: 0,
    positive: { passed: 0, total: 0 },
    failures: [],
  };
  let engine = new Engine(cmd);
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    const m = meta(src);
    if (!inScope(file, src, m)) {
      out.outOfScope++;
      continue;
    }
    // A test passes only if it passes in every mode it runs in.
    let ok = true,
      why = "";
    for (const mode of modes(m)) {
      if (engine.dead) engine = new Engine(cmd);
      const { source, strict } = compose(src, m, mode);
      const a = await engine.run(source, strict, opts.timeoutMs ?? 10_000);
      if (Boolean(a) && passes(m, a)) continue;
      ok = false;
      why =
        `${strict ? "strict" : "sloppy"}: ` +
        (Boolean(a)
          ? Boolean(at(a, "ok"))
            ? "completed, but expected " +
              (m.negative ? m.negative.type : "async completion")
            : `${shown(at(a, "error", "name"))}: ${shown(at(a, "error", "message") ?? "")}`.slice(
                0,
                160,
              )
          : "engine hung or died");
      break;
    }
    if (!m.negative) {
      out.positive.total++;
      if (ok) out.positive.passed++;
    }
    if (ok) out.passed++;
    else {
      out.failed++;
      if (out.failures.length < (opts.keepFailures ?? 20))
        out.failures.push({ file, why });
    }
  }
  engine.close();
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--engine-cmd");
  const cmd = i >= 0 ? args.splice(i, 2)[1]! : "target/release/engine";
  const verbose = args.includes("--verbose");
  const files = args.filter((a) => a !== "--verbose").flatMap(testsUnder);
  const r = await runTests(files, cmd, { keepFailures: verbose ? 200 : 0 });
  if (verbose) for (const f of r.failures) console.log(`${f.file}: ${f.why}`);
  const total = r.passed + r.failed;
  const pct = (a: number, b: number) =>
    b ? ((a / b) * 100).toFixed(2) : "0.00";
  console.log(
    `total: ${r.passed}/${total} passed (${pct(r.passed, total)}%); tests that should run: ${r.positive.passed}/${r.positive.total} (${pct(r.positive.passed, r.positive.total)}%); ${r.outOfScope} out of scope`,
  );
}
