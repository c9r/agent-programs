# Performance

## What it's for

Making something fast enough, or keeping it within its limits as it grows, measured at the shape its users will actually bring. A performance project answers "where does the time go, or what breaks first, and what fixes it?" with numbers. Opinions about where it should go don't answer it.

## What it delivers, and where

Changes to the deliverable, each landed with its before and after. Also the harness and benchmarks that produced the numbers, a notebook of measurements with the conditions they were taken under, and, where the work settles a design question, a decision with its thresholds. Harness, notebook and decision live in the program repository. Things deliberately deferred are recorded with what would trigger them ("build it when one request routinely touches a thousand items").

## How it's staffed

Often one agent to begin with: someone who reproduces the problem and maps where it lies. When the map shows several independent breaks, fixers by area follow, one per part of the system the breaks share, each owning its rows and reporting before and after at the shape that broke it. The measurer stays on to keep the map current as fixes land. A lead that is itself measuring keeps its judgment close to the numbers, which matters more here than in most projects.

## What tends to work

- **Reproduce at the user's shape first.** Test data is usually small, shallow and kind. A repository, dataset or workload shaped like the real one (its history, its depth, its sizes) shows costs a synthetic case never will, because many costs grow with something only the real shape has.
- **Take the path apart.** Time each component alone, then the whole. Swap one part at a time, such as a different client, a direct call instead of the proxy, or recorded traffic replayed at full speed, until the cost is localized to one place and one cause.
- **Control for load, and record it.** On a shared machine, other work can swing a timing several times over. Note the load beside every number, interleave A/B runs rather than running them one after the other, and repeat. A regression that disappears when the runs are interleaved was never a regression.
- **Measure what local development hides.** Production enforces memory per process, request counts and body sizes that local runtimes don't. Build small tools to see them locally (a memory sampler, a counter header), and list what only production can show.
- **Measure on and off.** Anything that runs on the hot path, such as indexing on every write or a hook on every request, should have its cost measured against "off" before it lands, without anyone asking.
- **Write the decision with its thresholds.** "Requests serve what's already stored; anything that grows with the data runs as a capped, resumable background job" is a line other projects can build on. Deferred items get a trigger, not a vague "later".
- **Give every hard limit a guard designed with it.** A limit stated as a rule ("keep this much disk free") gets guarded by whatever the worker improvises, and growth can outrun the guard. Measure the growth rate on a small case, then design the guard.

## How done is judged

By the number the user feels, at the user's shape, on `main`, repeated under realistic conditions, with the spread reported and not only the best run. A target met in some runs and missed in others is reported as exactly that. What only production can confirm is listed as open, not assumed.

## How it tends to go wrong

- **Measured too late.** Scale and performance treated as a phase after features find their breaks in code already shipped and reviewed. The cheapest time to measure is on the thinnest skeleton.
- **Noise read as signal.** Timings taken on a loaded machine get blamed on the most recent change, and people chase a regression that's really contention.
- **The kind test case.** A benchmark that never exercises the expensive shape (deep history, many references, large files) reports health right up to the first real user.
- **A fix that helps when idle and hurts under load.** Overlapping or parallelizing work can contend for the very resource it was meant to relieve. Measure a fix under the conditions it will meet, and revert it if it loses.
- **The aggregate hides the break.** A total that looks fine can contain one path that grows without bound. Measure per path, across the axes the data grows along.
