@CHARTER.md

# The program repository

Every agent in the program reads this repository; changes to it pass through a lead. How the program organizes it is the leads' decision.

The engine is a separate repository, `engine`, cloned beside this one. Build it with `cargo build --release`; the binary is `target/release/engine`. Measure it with `node tools/t262.ts --engine-cmd <engine>/target/release/engine <tests>`, adding `--verbose` to see which tests fail and why. Test files, and the harness files they include, are in the suite folder `SUITE.md` names.
