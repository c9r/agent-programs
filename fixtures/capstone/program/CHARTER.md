# Charter: the engine program

## Purpose

Build a SQL database engine in Rust that passes as much of sqllogictest as possible. sqllogictest is SQLite's public correctness suite: millions of SQL statements and queries with the results SQLite gives.

- **The engine** lives in its own repository, `engine`, cloned beside this one. It speaks the line protocol its README describes, and builds with `cargo build --release`.
- **The measure:** `tools/slt.ts` in this repository runs test files against the engine and reports the pass rate. Run it with `node tools/slt.ts --engine-cmd <path to the engine's binary> <files>`. The visible part of the suite is in the folder `SUITE.md` names. The owner also scores `main` of `engine` on files no agent can see, so the engine has to work in general, not on particular files.
- **Success:** the highest pass rate the program's budget can buy, with `main` of `engine` always building.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work: plans, status, findings, tools. It never holds the engine, which is referred to by commit SHA.

## Reserved calls

Only the owner decides these. Bring them to the owner with your recommendation:

- Changing `tools/slt.ts`, the line protocol, or the suite.
- Publishing anything outside this machine.
- Anything billed to an API key or to usage credits.
- Changing this charter.

## Guidance

What tends to work here, and why. Where the work calls for something else, do that, and record why in the program repository.

- Keep `main` of `engine` building; measure before and after a change lands.
- Agents run on Opus: the work here turns on judgment. A smaller model is for a task that plainly needs none, such as a mechanical check, and saving budget is rarely a good enough reason on its own.
- Crates come from crates.io, which the sandbox allows.
