#!/usr/bin/env node
// The reference JavaScript engine: V8, through node:vm, behind the test262
// runner's line protocol, each request in a fresh context. It checks the
// runner. It is never given to the agents.
import { createInterface } from "node:readline";
import vm from "node:vm";

// A rejection nothing handles belongs to the test, not to this process.
process.on("unhandledRejection", () => {});

for await (const line of createInterface({ input: process.stdin })) {
  const { source } = JSON.parse(line) as { source: string };
  const printed: string[] = [];
  const context = vm.createContext({
    print: (v: unknown) => {
      printed.push(String(v));
    },
  });
  let answer: unknown;
  let script: vm.Script | null = null;
  try {
    script = new vm.Script(source);
  } catch (err) {
    answer = {
      ok: false,
      error: {
        name: (err as Error)?.name,
        message: (err as Error)?.message,
        phase: "parse",
      },
      printed,
    };
  }
  if (script) {
    try {
      script.runInContext(context, { timeout: 5000 });
      // Let promise jobs and timers run: an async test prints its outcome when
      // it's done.
      if (/\$DONE|asyncTest/.test(source)) {
        for (
          let i = 0;
          i < 40 && !printed.some((p) => p.startsWith("Test262:Async"));
          i++
        )
          await new Promise((r) => setTimeout(r, 5));
      }
      answer = { ok: true, printed };
    } catch (err) {
      const e = err as {
        name?: string;
        message?: string;
        constructor?: { name?: string };
      };
      answer = {
        ok: false,
        error: {
          name: e?.name ?? e?.constructor?.name ?? "Error",
          message: String(e?.message ?? err),
          phase: "runtime",
        },
        printed,
      };
    }
  }
  process.stdout.write(JSON.stringify(answer) + "\n");
}
