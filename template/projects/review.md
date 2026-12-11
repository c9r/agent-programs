# Review

## What it's for

An independent look at what lands, as its user will meet it, before the owner looks. Builders review their work against what they meant to build. A reviewer looks at what's actually there. Review also keeps the automated gate, which holds what has already been decided so nobody has to look at it again.

## What it delivers, and where

Critiques in the program repository, filed beside the shots or code they judge, under the SHA they judge, so anyone can see what was looked at and when. Each finding goes to the agent who owns the fix, with the file and what's wrong. Measurable findings become checks in the gate. Where the program publishes screenshots or examples, review keeps them current.

## How it's staffed

A reviewer outside the team whose work it reviews. A reviewer that reports to the builders' lead shares their picture of what matters, so it looks where they look, and the owner finds what it missed. One reviewer kept on for a long time at low cost suits the role, because a reviewer's value grows with what it has already seen. Different kinds of look call for different reviewers: a visual reviewer, a security reviewer reading as an attacker, a skeptic reading a report. For a broad threat review, split the system into areas, have several reviewers read them in parallel, and have the lead verify each severe finding in the code before anyone acts on it.

## What tends to work

- **Point the checklist where the user looks.** Whole screens at each width and theme show layout. Interaction states (hover, focus, pressed, current, disabled, empty, error) at twice the size show what whole screens hide.
- **Use cheap mechanical checks first.** Compare each set of shots with the last to see what changed, and measure what can be measured (page widths at phone size, request counts, contrast), so the reviewer's eye goes where judgment is needed.
- **Route every finding to its owner.** Fix your own, and send the rest with enough to act on.
- **Turn measured defects into checks and keep judgments as judgments.** A defect turned into a test doesn't come back, and one fixed by hand recurs elsewhere. Taste encoded as a check overrides the designer everywhere at once. Keep a check if it measures a defect, and remove it if it prescribes a look.
- **When a finding is fixed, look for the pattern.** The defect a user reported usually has siblings. Audit for them in the same round.
- **Count what a gate costs everyone.** A check on every landing in every project multiplies its time, load and side effects by all of them.
- **Name a fallback reviewer.** A request to an agent that has stopped is lost without a sound.

## How done is judged

Review is working when the owner finds nothing first. Its record is what it caught and when, and what got through anyway, with why. A review that passes everything isn't evidence of quality. It raises the question of where the review is looking.

## How it tends to go wrong

- **Shooting what's easy, not what's seen.** Whole pages reviewed at a scale where a small defect in one state is invisible. The checklist has no section for states, so nobody looks at them.
- **Checking what's easy to check.** Alignment, copy and compliance with written rules crowd out the question that matters: is this good, as its user would see it? A list that gets fixed is not a result that's right.
- **Crops in place of the whole.** Close-ups pass what the whole screen shows in seconds.
- **The reviewer inside the team.** Shared assumptions mean shared blind spots.
- **Gaps between reviewers' areas.** Each lead reviews its own code closely, and the hole is in the part nobody reads as an attacker, such as a sandbox that fails open or a secret reachable from a job.
- **Fixing the instance.** The reported case is fixed, and the same pattern lives on elsewhere until someone audits for it.
