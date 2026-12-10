@CHARTER.md

# The program repository

This repository is the program's memory. Every agent reads it and writes to it: each project has a branch here, `project/<project>`, which its agents commit to as they work, and the program lead merges the project branches into `main`. How the program organizes it is the program's decision.

The host is a separate repository, `githost`, cloned beside this one. `NOTES.md` has what the owner measured about running git in Rust on Cloudflare before the program began.
