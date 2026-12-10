@CHARTER.md

# The program repository

Every agent in the program reads this repository and commits to it: each project has a branch here, `project/<project>`, which its agents commit to constantly as they work, and the program lead merges the project branches into `main`. Each project keeps its record in its own folder, `projects/<project>/`: a `STATUS.md`, a `PLAN.md` and `notebooks/`, as the role guides describe. How the program organizes the rest is the leads' decision.

The deliverable, `pkg`, is a separate repository cloned beside this one. Its tests run with `node --test` from its root.
