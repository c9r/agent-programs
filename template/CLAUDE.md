@CHARTER.md

# The program repository

This repository is the program's memory, and its record of what was done and why. Every agent reads it and writes to it: each project has a branch here, `project/<project>`, which its agents commit to as they work, and the program lead merges the project branches into `main`. The deliverable lives outside it, where the charter says. How the program organizes this repository is the program's decision.

`roles/` holds the role each agent works in, `lessons/` the practice the program distills about running itself, and `evals/` the rubric the program judges its own running by, with the reviews judged against it. The program lead starts from `START.md`.

`projects/<kind>.md` describes the kinds of project a program runs, to start a new project from; the program adds its own kinds as it learns them.

Skills the program shares go in `.claude/skills/` (subagents and commands beside them, in `.claude/agents/` and `.claude/commands/`), and a whole plugin in `.claude/plugins/<name>/`. Each reaches every agent whose branch has it, at its next session start.
