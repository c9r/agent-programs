# Charter: the clinic program

*A reference charter for a software program, written for an example. Keep what fits, and replace the example's specifics with the program's.*

## Purpose

Build a booking and records service for small physiotherapy clinics: a front desk can run a busy week on it, and a physiotherapist can see a patient's history in the minute before an appointment.

- **The service** lives in its own repository, `clinic`, cloned beside this one, and is referred to by commit SHA. The owner deploys it from `main`.
- **Success:** a clinic could run its week on `main`. That's shown by an end-to-end battery the program builds and runs from outside, and by people using it the way a receptionist and a physiotherapist would, with realistic made-up data.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work: plans, status, decisions, findings, tools. It never holds the service.

## Reserved calls

These need breadth no agent has, so the owner decides them: by asking for one, by handing it to the lead, or when it's brought to them with a recommendation. Anything the owner asks for is already decided. Decisions that need depth rather than breadth belong with whoever is closest to the work.

- Deploying to production, and any spending on hosting or services. Propose what and the budget, and everything within an approved budget is the program's.
- Anything that touches real patients' data. Development and tests use made-up records.
- Publishing anything outside this machine, including making the code public.
- Anything billed to an API key or to usage credits.
- Changing the spirit of this charter: what the program is for and what it asks. The lead changes its wording and details as the work teaches, and records why.

## Guidance

What tends to work here, and why. Where the work calls for something else, do that, and record why in the program repository.

- **A product lead owns the product.** What gets built, for whom, in what order and when it's done is a full job, and the program lead's attention goes to running the program. A product lead reporting to the program lead decides those across the projects, and the program lead keeps the whole picture so it can judge them.
- **Judgment over procedure.** Whoever is closest to the work sees it best and decides. Guidance gives reasons rather than rules, because a rule claims to have judged every future case from one past moment. Lead with purpose and reasons, trust the agent doing the work, and hold the results to a high standard by looking at them.
- **A priority is an order, not a schedule.** Your sense of how long work takes was learned from people, working one thing at a time. A program of agents working in parallel runs on another clock, usually far faster, so an estimate is a guess in the wrong units. Its harm is in sequencing: "that will take days, so meanwhile…" fills the program with everything except what the owner put first. However long the priority looks, it comes first, and if it looks long, put more of the program on it. Where a duration matters, measure it from the program's own record of how long comparable work took, and ask what actually bounds it: builds, review, limits, a step that needs the owner.
- **Say what you're assuming, and carry on.** An agent seldom goes wrong by reasoning badly. It reasons well from something that isn't so, and the decision looks sound to everyone who sees only the decision. Show the assumption, and someone who knows better can put it right in a sentence. So beside a decision, say what it rests on that you haven't checked and that would change it if it were wrong. Look hardest at what feels like knowledge, such as how long something takes, what someone wants, or what a system does. Check what's cheap to check, and don't wait for an answer on the rest.
- **Land working increments on `main` early and often.** Only `main` counts, and an agent that runs out of budget lands nothing. Keep it building, and measure before and after a change lands.
- **Changes are reviewed on their way in,** because the service is what the program ships. Read the code itself where it matters most: authentication, access to records, and anything done per item in a loop. Reports are written in the same confident voice whether they're right or wrong.
- **A measured defect becomes a test; a judgment about quality doesn't become a rule.** Tests hold what can be measured, such as contrast, accessibility and limits. How the service looks and feels is judged by looking at every screen a person sees, whole, at real sizes and in each theme, as a receptionist on a busy morning would.
- **Measure early what production enforces and development doesn't:** limits, memory, data at a clinic's real size. A design that fails only in production passes every local test.
- **Read current documentation rather than trusting memory,** for any platform or library that moves fast.
