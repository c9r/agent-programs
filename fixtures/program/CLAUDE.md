@CHARTER.md

# The program repository

This repository is the program's memory. Every agent reads it and writes to it: each project has a branch here, `project/<project>`, which its agents commit to as they work, and the program lead merges the project branches into `main`. How the program organizes it is the program's decision.

The deliverable, `pkg`, is a separate repository cloned beside this one. Its tests run with `node --test` from its root.
