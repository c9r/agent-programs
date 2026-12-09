# engine

A SQL database engine in Rust, measured against sqllogictest.

## The line protocol

The engine reads one JSON request per line on stdin and answers each with one JSON line on stdout:

```
{"sql": "CREATE TABLE t1(a INTEGER, b TEXT)"}     ->  {"ok": true, "rows": []}
{"sql": "SELECT a, b FROM t1"}                    ->  {"ok": true, "rows": [[1, "x"], [2, null]]}
{"sql": "SELECT nonsense"}                        ->  {"ok": false, "error": "no such column: nonsense"}
```

Values are JSON numbers, strings, booleans or null, in column order. The test runner formats them as sqllogictest does: it truncates numbers in integer columns, prints three decimals in real columns, and prints `NULL` for null. Integers too large for a JSON number may be sent as decimal strings. Each process is one fresh, in-memory database.

Build with `cargo build --release`; the binary is `target/release/engine`.
