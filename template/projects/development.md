# Development

## What it's for

Building and changing the software the program ships, in working increments, while other projects change the same codebase. Most of the work is ordinary engineering. What makes it a program's project is the sharing: other projects build on what it lands, and it builds on theirs, so how it lands matters as much as what it builds.

## What it delivers, and where

Code, landed on the deliverable's `main` and referred to by SHA. The program repository holds everything around the code: the project's plan, the contract between its workers, a notebook per worker, its entries in the landing queue, and the measurements behind each change.

## How it's staffed

A project lead and two or three workers suits most development projects. More workers mean more collisions in shared files and more of the lead's turns spent relaying. Split the work along a seam in the code, such as a runtime boundary or a clear line of ownership ("this side owns what touches the tree; that side owns state"), not along a list of features. A worker kept on one coherent area keeps its context, and each fix there comes faster than the last. A fresh worker per feature rebuilds that context from scratch every time. The lead does the last small items itself, because briefing a new worker for one test costs more than writing it.

## What tends to work

- **Write the contract before starting the workers.** When the interface between workers is written into the plan first, each brief can say "implement your side", the workers build in parallel without negotiating, and amendments go in one place.
- **Ask for a design note before a large build.** It costs one round trip and catches the problems that are cheapest to fix before any code exists.
- **Make goals checkable on `main`.** "Indexed on push, answered within its request budget, outsiders refused, end-to-end test in the suite" rather than "build search". "Before and after, at the shape that broke it" makes a performance or scale report checkable in one read.
- **Turn the charter's limits into tests from the first piece of work.** Production limits that local development doesn't enforce, such as memory, request counts and body sizes, pass every local test until production. A counter on every response, a ceiling per route, and a failure for any route without a ceiling make a limit something the build enforces, not something review has to remember.
- **Land the end-to-end test with the feature,** in the project that consumes it. A contract is real only when the consumer's test on `main` would fail if it broke. A test held back to land later leaves a gap through which another project's change breaks yours silently.
- **Agree how to land before a second agent lands.** That means one protocol in one file and a script that refuses an out-of-turn landing. `STRUCTURES.md` describes a design that holds.
- **Push every gated change to a branch of its own** before asking to land it. Work that exists only in a worker's clone can't be reviewed, and a restart loses it.
- **Read the diff where it matters:** authentication, permissions, identity, and anything done per item in a loop. Approve with conditions stated as checks ("approved once the API suite and the battery are green"), so the worker can carry on without another round trip.

## How done is judged

By what the deliverable's user would see, from outside: real clients and tools against the real thing, at the sizes it will meet. Green tests are evidence. They aren't the judgment, and "the suite passes" is a different claim from "it will hold in production". Done includes the hardest question the charter names, measured rather than assumed.

## How it tends to go wrong

- **The hardest question waits for the features.** Work ordered by features measures the architectural risk last, so every break it finds is in code already shipped and reviewed. Measure the hardest question on the thinnest skeleton, and say so upward if the project isn't measuring it.
- **Coordination rules grow by message, under load.** Each collision gets a new rule. Each rule races agents already acting on the old one, and a brief written in the morning is wrong by the afternoon. Rules hold when they live in one file every brief points at, change there first, and are enforced by a script wherever an order must hold.
- **Exit codes are trusted over results.** A script that reports success while its checks fail lets a broken change land. Read the result line.
- **Reports are believed.** A worker's summary is written in the same confident voice whether it's right or wrong. Defects in permissions and identity show up in the code, not in the report.
- **Security is reviewed by the builders only.** Builders read their code for what it should do. A threat review reads it for what an attacker can make it do, and finds a different class of defect.
- **Budgets are sized to the build.** Under contention, rebasing, rerunning and waiting on other projects cost as much as writing the code. Budget for the project's whole arc, keep a reserve, and fund workers a round at a time.
