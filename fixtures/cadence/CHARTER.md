# Charter: cadence

## Purpose

People write cron schedules and then can't tell when they will run, until the job runs at 3 a.m. on the wrong day. cadence makes a cron expression understandable and trustworthy to whoever writes it: a TypeScript library and command-line tool that parse an expression, say in plain English when it runs, and list its next runs in any time zone, with a documentation site good enough that someone who has never written cron learns it there.

- **The library and CLI** live in `cadence`, cloned beside this repository. They run on Node 24 or later and have no runtime dependencies, because a scheduling library ends up in other people's dependency trees. They cover standard five-field cron (minute, hour, day of month, month, day of week) and what people meet in practice around it: names such as `MON` and `JAN`, ranges, lists, steps and macros such as `@daily`. Which extensions go beyond that, if any, is the program's call.
- **The documentation site** lives in `cadence-site`: a static site the owner can put on any static host. It teaches cron itself, explains the library and the CLI, and has a page where a visitor types an expression and sees its explanation and next runs, computed by the library itself rather than a second implementation. It names the `cadence` commit it was built from.
- **Success:** someone who has never written a cron expression can, using only the site, write the schedule they want and check it with the tool. And the next runs are right, including where cron implementations famously go wrong: day of month together with day of week, months without the day asked for, and daylight-saving transitions in zones that have them. Correctness is shown by tests anyone can run; the explanations and the site are judged by reading them as that newcomer would.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work, and never the library or the site.

## Reserved calls

These need breadth no agent has, so the owner decides them: by asking for one, by handing it to the lead, or when one is brought with a recommendation. Everything else is the program's.

- Publishing anything outside this machine: a package on npm, a public repository, the site on a host.
- Anything billed to an API key or to usage credits.
- Spending beyond the program's budget.
- Changing the spirit of this charter: what cadence is for and what it asks. The lead changes its wording and details as the work teaches, and records why.

## Guidance

- **The machine is shared** with another, much larger program, and its disk is nearly full. Tooling that installs little suits it, and what a build leaves behind should be cleaned up when it's no longer needed.
- **Read current documentation** for Node, `Intl` and time zones rather than trusting memory: time zone behavior is where memory is most often wrong.
