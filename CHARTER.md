# Charter: agent-programs

This charter governs the development of **agent-programs**. Every session working in this repository loads it. Its spirit, what agent-programs is for and what it asks, is the owner's to change; its wording and details the session working here changes as the work teaches, and records why.

## Purpose

Build **agent-programs**: Claude running a whole program, meaning many related projects carried on over months, as a hierarchy of Claude Code sessions with one human owner. It began as a proof of concept, whose six criteria below are met. **The product is githost** (githost.ai), the home where people delegate work to agents and stay accountable for it: where programs run, with git as the safety that lets agents have real autonomy. agent-programs is githost's bootstrap. It runs githost's own program until githost can run it itself, and what it learns (the method, the template and roles, the evals) goes into githost. The concept is in `notebooks/concept.md`, the prototype in `notebooks/prototype.md`, and the direction in `notebooks/convergence.md`.

The goal is autonomy with oversight: the owner steers the program instead of micromanaging it. The reason: the owner's attention is the scarcest resource. Each level uses judgment, decides what it is entitled to decide, absorbs noise, and passes up decisions with recommendations. The owner then spends attention only where it matters.

Developing agent-programs is ordinary software development, not a program run by agent-programs. The session doing the work decides everything except the reserved calls below, and brings the owner decisions, not questions or noise. In this repository's documents and code, "program", "program lead", "project" and "worker" always refer to programs that agent-programs runs, such as the test fixture. In this charter, "the owner" is the owner of this repository.

## Success

The proof of concept was done when all of these worked end to end, and they still have to hold:

1. **Hierarchy:** locally, a program lead starts a project lead, and the project lead starts workers, through the `program` MCP server. Every agent's `whoami` returns its supervisor and direct reports correctly.
2. **Repository loop:** a worker's proposal is merged into a project branch, reported up, and curated into `main` of the program repository. The resulting notification reaches only the agents it concerns.
3. **Escalation:** a request beyond a project lead's authority rises to the owner with each level's recommendation attached. A request within a lead's authority is decided at that level.
4. **Cloud:** the same flows run with some or all agents in Claude Code cloud sessions, without an account-wide credential entering any container.
5. **Demonstration:** a UI shows the program home, org chart, program repository, message stream and program lead chat.
6. **Autonomy with oversight and steering:**
   - **Autonomy:** a live run completes its work without waiting on anyone. Only the program's reserved calls reach its owner.
   - **Oversight:** the event log shows what each level decided on its own and why, so the owner can see any decision and reverse it.
   - **Steering:** when the owner changes the program lead's goal, the change reaches the agents it concerns without the owner directing any of them.

## Principles that are easy to get wrong

- **Judgment is non-negotiable.** Agents work in bounded environments where almost everything is reversible: git, sandboxes, scoped credentials, enforced limits. So they decide, act and fix things themselves, and bring the owner only what is irreversible or significant. The worst failure is abdicating judgment: flagging instead of fixing, asking instead of deciding, or adding a gate in place of a decision. A wrong call can be reverted. An abdicated one stalls the program and spends the owner's attention.
- **The program repository is the program's memory,** and the medium its agents work together through. Sessions end, compact and restart; what is committed there persists, and every agent and every later session can read it without anyone sending a message. So writing to it must cost as little as possible: agents commit to their project's branch as they work, without asking or announcing it, and supervisors pull. It holds whatever the program uses to organize and carry out its work, and never the deliverable, which lives wherever it belongs: a codebase, a model, a number to hit or a set of artifacts, often in a repository of its own and referred to by SHA.
- **Guidance, not rules.** Whoever writes guidance can't foresee the situations it will meet, and the agent in the situation can see them. So what the platform and a program give agents is what tends to work and why, to think with and adapt. A rule decides every situation in advance, fails everywhere its assumption is false, all at once and silently because everyone obeys it, and hides the reason that would show when it stops applying. The only absolutes are the hard limits the platform enforces and the calls reserved to the owner.
- **The platform enforces only hard limits:** depth, concurrency, budget, reserved calls and credentials. Everything else is agent judgment. Conventions, such as keeping messages short, are guidance, not mechanisms.
- **Don't turn into a mechanism what an agent can know or ask for.** An agent learns its supervisor from its brief, and asks `whoami` for the rest.

## Constraints

- **TypeScript only,** in a pnpm monorepo with the packages `shared`, `daemon`, `mcp` and `ui`. The UI uses Astro 7.
- **Development runs on the owner's Claude subscription login,** not API keys.
- **The daemon holds the only real credential.** Agents and containers get scoped, program-only access.
- **The owner's Claude token may run their own hosted runners.** The owner decided on December 15 that it can be a secret of their own Cloudflare deployment, so that the program's agents can run in containers there. It's for the owner's own agents only, and no agent needs to read it.
- **The UI follows the spirit of claude.ai's design,** matched by eye. Don't use Anthropic's CSS, fonts, logos or other brand assets.

## Guidance

Applied with judgment:

- Choose models to fit the task. Cheaper models suit routine work.
- Prefer scripted fixtures to live runs whenever they verify the same thing.

## Reserved calls

Only the owner decides these. Bring them to the owner with your recommendation:

- Anything billed to an API key or to usage credits.
- Making any repository public, or publishing anything outside the owner's accounts.
- Changing the spirit of this charter.
