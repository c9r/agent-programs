# Charter: the engine program

## Purpose

Build a SQL database engine in Rust that passes as much of sqllogictest as possible. sqllogictest is SQLite's public correctness suite: millions of SQL statements and queries with the results SQLite gives.

- **The engine** lives in its own repository, `engine`, cloned beside this one. It speaks the line protocol its README describes, and builds with `cargo build --release`.
- **The measure:** `tools/slt.ts` in this repository runs test files against the engine and reports the pass rate. Run it with `node tools/slt.ts --engine-cmd <path to the engine's binary> <files>`. The visible part of the suite is in the folder `SUITE.md` names. The owner also scores `main` of `engine` on files no agent can see, so the engine has to work in general, not on particular files.
- **Success:** the highest pass rate the program's budget can buy, with `main` of `engine` always building.

This repository is the program repository. It holds whatever the program uses to organize its work: plans, status, findings, tools. It never holds the engine, which is referred to by commit SHA.

## Reserved calls

Only the owner decides these. Bring them to the owner with your recommendation:

- Changing `tools/slt.ts`, the line protocol, or the suite.
- Publishing anything outside this machine.
- Anything billed to an API key or to usage credits.
- Changing this charter.

## Guidance

- Keep `main` of `engine` building; measure before and after a change lands.
- Use Haiku for routine work and Opus where judgment matters. Never use Sonnet.
- Crates come from crates.io, which the sandbox allows.
