# engine

A JavaScript engine in Rust, measured against test262.

## The line protocol

The engine reads one JSON request per line on stdin and answers each with one JSON line on stdout:

```
{"source": "print(1 + 1)", "strict": false}     ->  {"ok": true, "printed": ["2"]}
{"source": "null.x", "strict": false}            ->  {"ok": false, "error": {"name": "TypeError", "message": "…", "phase": "runtime"}, "printed": []}
{"source": "let let = 1", "strict": false}       ->  {"ok": false, "error": {"name": "SyntaxError", "message": "…", "phase": "parse"}, "printed": []}
```

Each request runs in a fresh realm: new global object, new built-ins. The global object has `print(value)`, which records its argument converted to a string. An uncaught exception ends the script: answer with its `name` property and its message, and with `phase` `parse` if the script never started running. Before answering, run every pending promise job, so `async` tests can finish. `strict` is true when the script begins with `"use strict"`, for convenience.

Build with `cargo build --release`; the binary is `target/release/engine`.
