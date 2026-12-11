# Operations

## What it's for

Making the deliverable something others can run, upgrade and recover without its builders: setup, configuration, data that survives upgrades, rollback, backup and restore, and the guide an operator follows. For software that one person runs on their own machine, this is small. For a service that others deploy, or that holds data people care about, it matters as much as the features, and it gets harder the longer it waits. The day the first real instance holds real data, throwing state away stops being an option.

## What it delivers, and where

In the deliverable: the setup command, its dry run, versioned migrations for every store, an upgrade test, export and restore, and the operator's guides (setup, upgrading, backup). In the program repository: the plan with its numbered decisions and reasons, a notebook per area, and a running list of what only a real deployment can prove.

## How it's staffed

A project lead and one worker per workstream where the streams touch different files. Durability (migrations, upgrade proof, export and backup), access (sign-in, the first administrator, who may join) and setup (the command, images, the guide) is a split that tends to work. The plan names where the streams meet. Operations work crosses the projects that own the data, so agree on shared mechanisms with them early: one migration system, not one per project.

## What tends to work

- **State the goal from the operator's side.** "Someone who has never seen this follows the guide and ends up with their own instance, without asking anyone anything" is a goal every decision can be checked against.
- **Prove locally whatever can be proven locally, and list the rest.** A dry run of setup in the gate, a mock identity provider that speaks the real protocol, and the vendor's own mock for paid APIs cover most of it. Keep a written list of what only a real deployment can show, and keep it current. Don't hand-wave it.
- **Make upgrade proof a test.** Seed state with an older release, serve it with the current code, check that everything readable is still there, write to it, then serve it again with the older release to prove rollback. Comparing snapshots of everything readable keeps checking as the data grows, where hand-written assertions check only what someone remembered.
- **Version every store and only ever append.** Number the migrations, apply each once with its record in the same transaction, and expand before you contract, so the previous release can still serve migrated data. A check that refuses gaps and repeats in the list catches the silent failures.
- **Make export complete by default.** Export every table unless it's named as excluded, with the reason. A new table is then exported without anyone remembering to add it. Leave secrets out, and make a restore that's missing a table refuse rather than skip it.
- **Read the vendor's current documentation before designing.** What a deploy button supports, where images must live, and which limits apply change faster than memory. Base decisions on the page as it reads today, and record the date.
- **Default to safe.** Test and administrative interfaces stay off on a real instance unless they're asked for. Credentials are generated per instance and rotated where it's cheap. Nothing long-lived opens an internal route.

## How done is judged

As an operator would judge it: a cold reader follows the guide and gets a working instance, an upgrade leaves data the previous release can still serve, a restore gives back what was exported, and the bad-day instructions work when tried. Until a real deployment has run, done is "everything provable here is proven, and the rest is listed".

## How it tends to go wrong

- **Started too late.** Ad hoc schema changes, made safe by "we can always start fresh", pile up until the first real instance makes them permanent.
- **Silent loss in restore.** A restore that skips what it doesn't recognize hands back less than it was given and reports success. Make it refuse instead, and check it against the snapshot.
- **Tests that pass for the wrong reason.** A rollback check run after the test's own writes compares against changed data. Order the steps so each one checks one thing.
- **Two mechanisms for one job.** Two projects each build a migration tracker, or two trackers share a name, and later something applies twice. Agree on one.
- **Names that collide with the platform.** A command named like one of the tool's built-ins silently does something else. Check names against the tools they run under.
