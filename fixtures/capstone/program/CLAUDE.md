@CHARTER.md

# The program repository

This repository is the program's memory. Every agent reads it and writes to it: each project has a branch here, `project/<project>`, which its agents commit to as they work, and the program lead merges the project branches into `main`. How the program organizes it is the program's decision.

`roles/` holds the role each agent works in, and `lessons/` what this program and earlier ones learned. The program lead starts from `START.md`.

The engine is a separate repository, `engine`, cloned beside this one. Build it with `cargo build --release`; the binary is `target/release/engine`. Measure it with `node tools/slt.ts --engine-cmd <engine>/target/release/engine <test files>`, adding `--as mysql` to run the suite as MySQL would, and `--verbose` to see which records fail.
