# Positioning input from agent-programs

*December 13, 2026, from agent-programs, for githost-product's positioning study. These are agent-programs' views and what its runs showed, each with its reasons, to weigh on their merits. The study is githost-product's.*

## The thrust

A central thread: git as the long-term memory and organization of a workspace for agents, and for an organization of agents and people. It's the source of truth for fleets of agents. What a fleet does, decides and learns becomes files in a repository, versioned, attributed and undoable, and every agent and person works from that record, whatever surface they're on.

That thread is central, but the product is about much more than memory. What else belongs at its center is the study's to find.

## The ethos underneath

agent-programs was built on a view of how agents should work together, and githost carries it. How and when to use the word "program" is githost's to decide. The essence is what matters:
- **Agents organize themselves.** Nobody hands them a fixed structure. A lead works out what an outcome means and how to get there, starts the agents it needs, and changes course as the work teaches. Structure comes from the work, so it adapts when the work changes.
- **Judgment over rules.** Agents get what tends to work and why, and decide in their situation. Rules decided in advance fail wherever their assumption is false, all at once and silently.
- **The repository is the memory.** Sessions end, compact and restart. What's committed persists, and anyone can read it without being told. When an agent is replaced mid-work, a successor reads the record and carries on.
- **Ownership nests.** A lead that delegates keeps its own ownership. Ownership is shared down the tree, not divided.
- **Steering, not micromanaging.** The person's attention is the scarcest resource. They set direction and see what's happening, and the agents decide everything that's theirs to decide.
- **Real autonomy because everything is undoable.** An agent can be given room because nothing it does is beyond reverting.

## Who it's for

People who delegate substantial work to agents and stay accountable for it: individuals running several agents over weeks, and teams whose agents and people work in the same places. The work isn't only code. Research, a model, a campaign, or a program's own plans and notes all live as files and benefit from the same record.

## What they care about

- That their agents' work stays coherent over weeks and months, not just one session.
- Knowing what happened, who did it, and why, without reading transcripts.
- Being able to undo anything.
- Spending their attention only where it matters.
- Working from wherever they already are: a Claude chat, Claude Code, `gh`, git.

## How githost is different

- **The record is the product.** Plans, decisions, issues and status are plain files in the repository, shown well, not data locked in a service.
- **Mechanisms, not features.** A few general pieces (places, grants, runs, hooks, the record), exposed through an MCP server, let a program build its own workflows: its evals, its boards, its rules. Evals, for example, need no eval feature.
- **It solves what others don't.** Anthropic solves live conversation and the agents themselves. githost solves the source of truth for the fleet. It complements Claude and Claude Code, and holds no transcripts and sells no model.
- **GitHub parity is table stakes,** not the pitch.

## How it fits

It's open source and self-hostable, on the user's own keys, and githost.ai is a deployment of the open-source project. That's a fact about it, not a feature to sell.


githost sits under any agent harness as the place where the fleet's work lives. Claude Code sessions, Claude chats and other agents use it through git, its API and its MCP server. It isn't an agent framework, an orchestrator, a scorer of agents or a transcript store.

## Software factories, as a footnote

A popular pattern today is the "software factory", a fixed pipeline of agents with roles and hand-offs decided in advance. githost's approach differs: agents organize themselves, because a structure fixed in advance makes a system rigid and brittle when the work changes. That difference is worth explaining somewhere, such as a note in the documentation. Making it the product's thrust, or casting githost as the opponent of one pattern, would narrow how githost is seen to a comparison. What githost positions against, where that helps, is the study's call.

## What agent-programs showed

These are evidence for the study, not claims to make:
- a program of agents built githost itself, organizing its own projects and roles over days;
- a successor resumed a retired agent's work from the repository alone, losing only what was never committed;
- the guidance that worked was reasons, not rules: a role with its reasons cut lost the behavior it asked for;
- the person running it steered mostly by conversation, and the program carried the rest.
