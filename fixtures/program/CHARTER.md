# Charter: the pkg program

## Purpose

Maintain `pkg`, a small TypeScript utility package, and grow it with the functions its owner asks for. Success: every function has a test, and `node --test` passes on `main` of `pkg`.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work: plans, status, notes, decisions, scripts. It never holds the deliverable. `pkg` lives in its own repository, cloned beside this one, and is referred to by commit SHA.

## Reserved calls

Only the owner decides these. Bring them to the owner with your recommendation:

- Publishing `pkg` anywhere outside this machine, such as to a package registry.
- Anything billed to an API key or to usage credits.
- Changing this charter.

## Guidance

What tends to work here, and why. Where the work calls for something else, do that, and record why in the program repository.

- Keep changes small and tested.
- Fit each agent's model to its work: a cheaper model is often enough for routine work, and work that turns on judgment repays a stronger one. The budget is what a choice costs.
