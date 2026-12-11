# Structures that tend to work

Ways earlier programs organized themselves that held up, each with the reason it worked. They're examples to adapt, not requirements. A program small enough not to need one shouldn't carry it, and a program that finds a better way should use it and write down why.

## A folder per project

Each project keeps its record in a folder of its own, `projects/<project>/`. Merges into `main` stay simple, because projects rarely touch the same files, and anyone can find a project's state without asking. Three kinds of file have carried most programs.

- **A status** says where the project stands now, so whoever picks it up starts from there. Its first sentence should be true on its own. Rewrite it whole at the end of each round, from the sources (the history, the queue, the measurements), not from memory. A status edited piecemeal keeps stale sections nobody notices.
- **A plan** says what's intended and why. Write each decision into it when it's made, with who made it and when, so a change of direction shows and can be traced.
- **Notebooks by subject** keep what a status leaves out: the reasoning, the measurements, the dead ends. Entries that say who wrote them and when are easier to trust and to follow up. A line at the end of an agent's notes saying where it stands and what's next makes it a handover at any moment. One worker kept a single line, `Current: <branch>@<sha>; gate: <state>; next: <step>`, and anyone could pick up from it.

The program lead keeps the same three at the root for the program as a whole.

## Rounds

Work tends to move in rounds: a piece finished, a measurement taken, a decision made, a change of direction. The end of a round is the natural moment to bring the record current and commit it, while what the round found is still fresh. Saved for the end of a session, the record comes out thinner, and it's lost if the session ends first. Rounds are also the moment to look at the real thing again, as its user would.

## One file for what crosses projects

Decisions every project must build on, such as an interface between parts, a voice, a limit, or a definition of done, live in one file that every brief points at rather than restates. Change the file first, then tell the agents it concerns. A correction then reaches everyone at once, and nobody acts on a version that only existed in a message. Give each entry its source and its reason, quoting the owner's words where they're the source, so a reader can tell when the reason no longer holds.

## A landing queue for a shared deliverable

When several agents change one thing that has to stay whole, they need an agreed order. That could be a codebase's `main`, a model's training lineage, a published site, or a list of prospects. With one writer, none of this is needed. With two, set it up before the second one starts. One design, reached after a day of learning it under load:

- an entry goes in the queue when its work is ready, not before;
- changes land one at a time, in order, and only the program lead reorders;
- an entry that isn't ready when it reaches the front steps aside rather than holding the line;
- the check before landing is fast, under five minutes there, and run just before landing, so it tests what will actually land.

Where the order has to hold, a small script that refuses an out-of-turn landing holds it better than prose. In one program a push hook ended out-of-turn landings, which its rules written in prose never had.

## An archive for failures, marked as such

A failure is worth keeping, so that later agents can understand it. Its briefs, research and drafts, however, will be copied by any agent that finds them and doesn't know. One program moved three failed rounds of design into `archive/`, under a README headed "Not guidance" that says not to copy from it, and why it's kept. Keep what was learned in the lessons, where it carries its reasons, and keep the material itself out of the way.

## The machine is the owner's

On the owner's machine, everything agents start runs beside the owner's own work. Earlier programs learned several things there the hard way.

- **Processes outlive the commands that started them.** In one program, force-stopping a long check orphaned its children, and the machine's load reached about 300 before anyone saw why, because the sandbox hides other agents' processes. Give every long command a deadline. Start a server only inside the command that stops it.
- **Shared temporary space isn't shared safely.** One agent deleted another's running check. Use temporary folders of your own, and assume nothing on shared space is yours unless you created it in this session.
- **Disks fill.** Build caches and generated data grow quietly. Clean up what you made when it's no longer needed.
- **Screenshots hold the owner's display awake.** Each one taken through Chrome's capture raises a lock that keeps the screen on while it's taken. One evening, agents' checks and reviews raised that lock a thousand or more times an hour, and the owner's display never got five idle minutes to sleep. A frame from a DevTools screencast is the same image and takes no lock. Capture with screencast frames, and only as often as there's something to look at.
