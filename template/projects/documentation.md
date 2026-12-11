# Documentation

## What it's for

The text people and agents use to adopt and work with what the program built: the quick start, guides for each task, the reference, and the guides for operators and integrators. Documentation is often written inside the projects that build each feature, and that's where its accuracy comes from. A documentation project of its own earns its place once there's enough that someone has to own it as a whole: its structure, its voice, and whether a newcomer can get from nothing to working.

## What it delivers, and where

Docs beside the deliverable, in its repository, versioned with the code they describe so each release carries matching text. The program repository holds the plan, the audience each document serves, and the results of trying the docs cold.

## How it's staffed

A lead or a single writer who owns structure and voice, working with the projects whose features it describes. The feature projects write and update their own reference. The documentation project makes the whole coherent.

## What tends to work

- **Write for one reader per document** with one goal: a newcomer getting started, an operator upgrading, an integrator calling the API.
- **Make examples run.** Examples that are executed in the gate can't silently go stale.
- **Have someone cold follow each guide,** an agent with no context, against the real product, and fix every place it stalls.
- **Keep reference next to the code it describes,** so the change and its documentation land together.

## How done is judged

A reader who has never seen the product follows the quick start and ends up with it working, without asking anyone, and finds the answer to their next question where they'd look for it.

## How it tends to go wrong

- Docs describe what was planned rather than what shipped, or what shipped two releases ago.
- Every feature project documents its own corner in its own voice, and nobody owns the path from nothing to working.
- Examples are written once and never run again.
