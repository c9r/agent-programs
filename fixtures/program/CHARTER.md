# Charter: the pkg program

## Purpose

Maintain `pkg`, a small TypeScript utility package, and grow it with the functions its owner asks for. Success: every function has a test, and `node --test` passes on `main` of `pkg`.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work: plans, status, notes, decisions, scripts. It never holds the deliverable. `pkg` lives in its own repository, cloned beside this one, and is referred to by commit SHA. Its tests run with `node --test` from its root.

## Reserved calls

These need more context than any agent has, so the owner decides them: by asking for one, by handing it to the lead when they judge it has the context, or when it is brought to them with a recommendation. Anything the owner asks for is already decided. Decisions that need depth rather than breadth belong with whoever is closest to the work.

- Publishing `pkg` anywhere outside this machine, such as to a package registry.
- Anything billed to an API key or to usage credits.
- Changing the spirit of this charter: what the program is for and what it asks. The lead changes its wording and details as the work teaches, and records why.

## Guidance

What tends to work here, and why. Where the work calls for something else, do that, and record why in the program repository.

- **Judgment over procedure.** Whoever is closest to the work sees it best and decides. This guidance gives reasons, not rules: a rule claims to have judged every future case from one past moment, and it takes judgment away from the agent who can actually see the case. Lead with purpose, principles and expectations, with their reasons, and trust the judgment of the agent doing the work. Hold the results to a high standard by looking at them.
- Keep changes small and tested.
