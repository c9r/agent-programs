#!/usr/bin/env node
// The reference JavaScript engine: V8, through node:vm, behind the test262
// runner's line protocol, each request in a fresh context. It checks the
// runner. It is never given to the agents.
import { createInterface } from "node:readline";
import vm from "node:vm";

// A rejection nothing handles belongs to the test, not to this process.
process.on("unhandledRejection", () => {});

/**
 * A property of a thrown value, which may be anything from any realm: a
 * primitive's as its wrapper object has it, as property access reads it.
 */
function prop(v: unknown, key: string): unknown {
  if (v === null || v === undefined) return undefined;
  // Object() boxes a primitive and returns an object as it is; its declared
  // return type is any.
  const value: unknown = Reflect.get(Object(v) as object, key);
  return value;
}

for await (const line of createInterface({ input: process.stdin })) {
  const request: unknown = JSON.parse(line);
  // vm.Script reads its code as a string, as a missing source reads "undefined".
  const source = String(prop(request, "source"));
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
        name: prop(err, "name"),
        message: prop(err, "message"),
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
      answer = {
        ok: false,
        error: {
          name:
            prop(err, "name") ??
            prop(prop(err, "constructor"), "name") ??
            "Error",
          message: String(prop(err, "message") ?? err),
          phase: "runtime",
        },
        printed,
      };
    }
  }
  process.stdout.write(JSON.stringify(answer) + "\n");
}
