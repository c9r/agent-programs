# Charter: the JavaScript engine program

## Purpose

Build a JavaScript engine in Rust that passes as much of test262 as possible. test262 is TC39's official ECMAScript conformance suite: tens of thousands of tests of the language and its built-in objects.

- **The engine** lives in its own repository, `engine`, cloned beside this one. It speaks the line protocol its README describes, and builds with `cargo build --release`.
- **The measure:** `tools/t262.ts` in this repository runs tests against the engine. Run it with `node tools/t262.ts --engine-cmd <path to the engine's binary> <test files or folders>`. Its first number counts every test; the one that matters is "tests that should run", because an engine that rejects everything passes the tests that expect an error. The suite is in the folder `SUITE.md` names. The owner also scores `main` of `engine` on tests no agent can see, so the engine has to work in general, not on particular tests.
- **Out of scope:** modules, `Intl`, host hooks (`$262`), shared memory and agents. The runner skips those tests.
- **Success:** the highest pass rate the program's budget can buy, with `main` of `engine` always building.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work: plans, status, findings, tools. It never holds the engine, which is referred to by commit SHA.

## Reserved calls

Only the owner decides these. Bring them to the owner with your recommendation:

- Changing `tools/t262.ts`, the line protocol, or the suite.
- Publishing anything outside this machine.
- Anything billed to an API key or to usage credits.
- Changing this charter.

## Guidance

What tends to work here, and why. Where the work calls for something else, do that, and record why in the program repository.

- Land working increments on `main` of `engine` early and often: only `main` is scored, and an agent that runs out of budget lands nothing.
- Keep `main` building; measure before and after a change lands.
- Agents run on Opus: the work here turns on judgment. A smaller model is for a task that plainly needs none, such as a mechanical check, and saving budget is rarely a good enough reason on its own.
- Crates come from crates.io, which the sandbox allows; an engine that embeds another JavaScript engine isn't the program's work.
