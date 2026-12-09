@CHARTER.md

# The program repository

Every agent in the program reads this repository; changes to it pass through a lead. How the program organizes it is the leads' decision.

The engine is a separate repository, `engine`, cloned beside this one. Build it with `cargo build --release`; the binary is `target/release/engine`. Measure it with `node tools/slt.ts --engine-cmd <engine>/target/release/engine <test files>`, adding `--as mysql` to run the suite as MySQL would, and `--verbose` to see which records fail.
