# Charter: the pkg program

## Purpose

Maintain `pkg`, a small TypeScript utility package, and grow it with the functions its owner asks for. Success: every function has a test, and `node --test` passes on `main` of `pkg`.

This repository is the program repository. It holds whatever the program uses to organize its work: plans, status, notes, decisions, scripts. It never holds the deliverable. `pkg` lives in its own repository, cloned beside this one, and is referred to by commit SHA.

## Reserved calls

Only the owner decides these. Bring them to the owner with your recommendation:

- Publishing `pkg` anywhere outside this machine, such as to a package registry.
- Anything billed to an API key or to usage credits.
- Changing this charter.

## Guidance

- Keep changes small and tested.
- Use Haiku for routine work and Opus where judgment matters. Never use Sonnet.
