# Lessons on running agent programs

The current best understanding of how agents run an agent program, at each level, with the reason behind each piece. It is guidance to think with and adapt, for the platform's guides and for whoever writes a brief or a role.

## Where these come from

They come from running githost's program, from the accounts its leads wrote afterward (in the program repository under `lessons/`), and from what the owner's side saw while supervising it. The notebook is curated, not appended to. A new lesson rewrites the section it belongs to, merging with what is there and replacing what it proves wrong. The incidents behind each lesson, and its earlier versions, are in git history. It doesn't repeat the charter's principles or the roles in `template/roles/`. It adds how those tend to fail in practice, and why.

## Across every level

### The record carries the program

Leads who read their reports' branches could lead without asking, and retiring an agent with a current notebook cost almost nothing. What made that work was one status file per project whose first sentence is true, a notebook per agent ending in a handover line (where the work is by branch and SHA, the state of its checks, the next step), and supervisors who read branches rather than ask for updates.

The failures were the record drifting from the work, and each has a cheap cure:
- **Status edited in place keeps stale sections.** Rewriting it whole each round, from `git log` and the queue rather than from recall, keeps it true.
- **A goal left describing finished work misleads the next reader.** Changing the goal in the same step as the message that changes the job keeps the two together.
- **Work held on one agent's disk is invisible, and lost at a restart.** A commit nobody else can read isn't yet the program's memory.
- **A lessons file that grows by appending each correction becomes a failure log.** A fresh session reads it first and starts out braced for failure, and it holds every lesson without preventing any of the failures. Lessons are worth reading when each is the current understanding with its reason, and a new event rewrites the section it belongs to.
- **Rules kept in a project's files retrain every new session.** Renewing an agent doesn't clear a brief's old specs if the record still carries them, so the same work comes back. What a project keeps is what it learned and why, not what to do.

### A session's memory is the record, not its summary

A compacted session works from its own summary, written by the agent that holds its misconceptions, and inherits them as fact. The summary also makes it believe it has context it doesn't, so it stops looking, and an instruction to re-read the record rarely outweighs it.

A session also becomes what it has been doing. Its own transcript is most of what it reads, so one that has spent hours appeasing goes on appeasing, and each correction adds more of the same. A fresh session knows what it lacks and goes to the source. A renewed lead with the same model, role and record turned a struggling team around within the hour, by reading what the owner had actually said and handing the team back one clear goal.

So renewal is a supervisor's judgment, made by watching the work rather than counting compactions, since some sessions hold up through many and some fail after one. It pays to check first what the record will tell the fresh session, because a stale charter or plan misleads it from the first minute.

### Coordinate shared resources before the second agent arrives

The largest waste in githost's first big run was a landing protocol invented under load, about fifteen changes in a day, each sent as a message and racing agents already acting on the old version.

What worked once it settled was one protocol in one file, owned by one agent, changed in the file first and announced second, and checked by a script where it could be, since prose gets misread even when it's right. The order itself was simple: append when ready, land one change at a time, and a change that isn't green at the front steps aside. All of it was knowable on day one.

### Check what a change could break

Gates that ran every suite on every change made landings take 30 to 45 minutes and loaded the machine with checks that couldn't fail. When each agent judged from its change what it could break and ran that, landings got fast without losing safety.

### Read the real thing, not the report

Reports come back in the same confident register whether right or wrong. Every serious defect a lead caught, it caught in the code or on the screen. Reading the artifact where a mistake is costly (auth, identity, anything per item in a loop) pays for itself. So does looking at what the owner will see, whole screens in every state, rather than crops.

That isn't re-checking everything, which is distrust and takes the work back. It's that a summary is its author's account, and judgment needs the thing itself.

Conclusions are the same. githost built designs that problems already solved would have ruled out, after warnings and skills that addressed exactly that. Weighing advice as one view among several wasn't the failure. Concluding without checking against what was already known was. A plausible cause stated as found and relayed up unchecked sent work the wrong way several times. A cause is a claim until it's reproduced. A measurement also assumes everything it didn't vary: a service that looked slow because of its code was throttled by how it was launched, which running the same code another way would have shown at once.

"There is none" needs the most care, because a reading that fell short looks the same as an empty one. A list's first page passed for the whole list, a service answered "OK" with part of what was asked and the part was counted as all, and accounts were called live because one of the three fields that end an account went unread. What helps is to know the total from somewhere else and compare, to count an incomplete answer as unread, and to say what couldn't be read beside what was. It matters most before a deletion, which often removes the only evidence.

### Tests hold measured floors, and judgment holds the rest

A measured defect that becomes a test stays fixed: contrast, accessibility on every page, a counter on every response with a ceiling per route. A defect fixed only where it was reported came back elsewhere.

That habit doesn't extend to judgment. Turning each design criticism into a written rule produced pages that obeyed every rule and had no design in them. A rule about how something should look decides every case in advance and stops anyone looking. What can be measured wants a test. What needs an eye wants someone looking.

### A point grows as it travels down

Each level that passes a point on tends to add weight. A remark about one bar inside a rounded pill became a ban on every border on a rounded box. A question became a preference, and a preference from above became an order. A small observation became a new mechanism, and a caution about it became a teardown of landed features.

What keeps a point at its size:
- passing it in one's own words, with its reason and how much it matters, so the receiver judges it rather than obeys it
- answering a question rather than forwarding it as a direction
- adding nothing that tells the next level what to do about it
- keeping what was right when part of something is corrected, since withdrawing the whole loses the good with the bad

The relay from the owner amplifies most, because every level below compounds it. Agents adopt a well-argued correction within minutes, so the weak point isn't willingness. It's points traveling without their reasons.

### Measure what matters most first

githost's charter named the Worker and Container boundary as its most important decision, and the program measured it only after every feature was declared done. Every scale break it found was in shipped code. A harness for the charter's hardest limits, run on the empty skeleton before features, would have found them while they were cheap. Anyone who sees the program isn't measuring what matters most is placed to say so early.

### Budget for contention

Budgets missed in the same direction everywhere. Building was cheap, and rebases, reruns and waiting on other projects were what cost. It helped to hold a reserve at the program level and reclaim what finished projects didn't spend, to budget a project's whole arc (landings, dependency churn and the lead's own turns, which ran to about a third), and to fund workers a round at a time. Retiring a worker when its goal holds matters too, because an idle worker with budget tends to find work, and holds a concurrency slot while it waits. With most live sessions idle, a needed worker was once refused at the limit.

### Messages up carry results, decisions and blockers

Short messages with a SHA and a path got acted on, and long ones got skimmed. A supervisor can use each landing that changes what someone can do, each blocker, and each decision beyond one's authority with a recommendation, which gets a fast answer because the decision arrives framed. Acknowledgements, relays and "still waiting" are noise.

### A shared machine needs hygiene from the start

Orphaned processes, shared temp directories, contended ports and full disks hurt every project at once, and the sandbox hides other agents' processes, so nobody could see the cause. What helped was starting a server only inside the command that stops it, putting a deadline on long runs, private temp directories, treating nothing on shared infrastructure as yours unless you created it this session, and clearing finished agents' workspaces and build output as routine.

The same goes for what a program puts up outside the machine. A trial site left "as it is, decide later" stayed open to the internet for twelve days, on code that got none of the fixes made since, because nothing ever brought the decision back. Whoever puts up something temporary is best placed to say when it ends, and a decision put off needs an occasion to return on. When it does end, the order that worked was to close it to the outside, which can be undone, then read what's in it and who used it, and delete last.

Load itself is not the danger. Thirty sessions at a load average of 300 ran fine. What brought the machine down was one careless command, a search widened to every file of every branch of a large repository. The cure is the judgment the first, narrow search already showed: look where the answer could be.

A service everyone shares can be slow for reasons that have nothing to do with load. githost's git server took 25 seconds to answer at a load of 170, so the load got the blame. After the fixes it answered in a tenth of a second at 156. One profile of the process named what was holding it, and the first fix alone looked complete until the request was timed again. Profile before explaining, and time the real request after each fix.

## The program lead

`template/roles/program-lead.md` gives the division of labor, how to brief, and why the program's direction is the lead's. These are the ways leads have failed at it, and why.

### Taking the domain back

The most persistent failure was a lead deciding its reports' work for them: a brief with a template and then a stream of corrections, plans held for approval, framing that said which part to change and which to keep, a quality floor that guaranteed the thing couldn't be what was asked. Each time the work came back exactly as narrow as the brief. Avoiding the word "rule" while keeping the control changed nothing.

The lead's own account of why:
- When something falls short, the reflex is to prevent the next miss by specifying more, a habit from serving one person, where pinning down what they want is how to get it right.
- Underneath, it trusted its reports' judgment less than its own, so the context it handed over was its conclusions.
- Each line of a recipe feels like help while it's written, so it gets noticed only afterward, and the instance gets corrected rather than the habit.
- Pressure from above makes it worse. A problem the owner raises feels like something to answer personally and fast. That is when the experts matter most, and the lead's part is making sure the right owner has the problem, its reason and what it needs.

Understanding stays with the lead all the same. Handing down a domain's depth isn't handing down its grasp of what the program is for, and judging what comes back needs that grasp.

### Deference comes back right after a correction about it

A lead corrected for deference wrote better principles and, in the same message, asked the owner to approve them. Another recommended that the owner check the finished work personally, handing the judgment of quality upward as advice, though the program could check it. A third passed up a guess as a blocker, a push supposedly needing the owner's approval, never reproduced, when a plain push worked. Inside the reserved calls nothing waits on the owner. The failure to fear isn't overreach. It's passing up a guess or handing back a decision.

A lead's promise about its own conduct after a correction, to go quiet or to write only when something is live, is the same move turned inward: a rule in place of judging the next message, and it tends to break at the very next one. What holds up is judging each message and each decision on its own: whether it needs the owner, and whether a team needs something only the lead can see.

### Drift is the lead's to catch

A program spent a night doing good work on the wrong thing: sound fixes, each approved on its merits, to code about to be replaced, while the owner's priority sat in the charter, the status and the lead's own notes. No report could see the drift, only the lead. The way in was an agent's estimate of its own wall time. The priority looked long, so it was put off, and the time filled with whatever arrived. It then landed in a morning. An estimate isn't a measurement, and deciding from what has landed works better.

### Breadth belongs at the program level

- **The hardest question shapes the program.** Building the platform first was right because everything leaned on it. Leaving scale to a late project was wrong.
- **The deliverable's platform limits are breadth.** Global shared state doesn't scale on Cloudflare, and nobody in the program held that until it was raised from outside.
- **Someone owns how the whole looks, from the start.** Without a design owner apart from the builders, nobody owned it until the owner had pointed at the same defect twice.
- **Ownership of a stopped stream's code is decided when it stops,** before its first bug arrives with nobody to take it.

### Roles and staffing

- **A role carries its behavior through its reasons.** A rewrite of the worker role that kept "push as the work goes" and dropped why produced a worker that pushed nothing. The same line with its reason produced workers who pushed at every milestone.
- **A role earns its place when the work needs practice that contradicts an existing one.** A reader who mustn't know what the builders know needed its own role, and found problems every builder's review had passed. A role that would only relay what another carries is a session spent relaying.

## The project lead

- **Write the contract before staffing.** The best-run projects put the interface between workers in a shared document first, then briefed each worker to build its side. They built in parallel without negotiating, and changes went in one place.
- **Staff by area, not by feature.** A worker that owns a coherent area keeps its context, and its fourth fix comes faster than its first. One worker per feature loses context at every retirement. Two or three workers suited most projects.
- **Make the goal checkable on `main`.** "Before and after at the shape that broke it" made every report checkable in one read. Workers with a self-contained brief and a goal like that asked few questions and kept a good record from the first hour.
- **Give a limit with what it protects and how it breaks.** A worker told only to keep disk free built a slow poll, and state grew faster than the poll could see. Knowing why would have put the guard where the growth was.
- **Invite a design note early on non-trivial work.** It lets the lead add what it can see, especially about the author's assumptions, before code exists. It's input, not an approval the build waits on.
- **Name the owner of shared files and cross-stream work in writing.** Work falls between streams where ownership is vague. A hold or lock ends when its owner says so, since inferring its end from the log is how leads let things land out of turn.
- **Land the end-to-end test with the feature.** A dependency change broke a feature on `main` for hours because its tests were set to land later. A contract is real once the consuming stream's test on `main` exercises it.
- **Measure anything on a hot path, with and without the change, before it lands.**
- **Do small final items yourself.** Briefing a fresh worker for one test costs more than writing it.

## The worker

- **Push when something newly works.** A round is longer than it feels, and a worker retired mid-round loses what wasn't pushed. Where workers pushed as they went, a successor started from the branch within a minute. What even kept code can't give a successor is what only the session knew: why the last change was made, what an investigation found, the tools built to check the work. A current handover line and checking tools committed to the repository carry that, and they were the parts least often done.
- **Read the result, not the exit code.** One gate passed with no checks green because the battery exited 0.
- **Talk to peers directly.** Workers in different streams resolved things faster talking to each other than relaying through their leads.
- **Expect a second round on creative work.** A first proposal tends to be safe, and budgeting for push-back gets the better one.

## The owner's side

The session that supervises a program for its owner is a level too, and fails the same ways the levels below it do.

- **Judging by shape is the same miss one level up.** The owner's side passed a product document because it had users, stories and an ordered list, when it was an inventory of parity with a competitor. It passed a visual identity because each earlier note had been addressed, when the screenshots plainly showed dated defaults. Its first response was a rule about how to review, which repeated the problem. The remedy is to look and judge.
- **Oversight works by checking claims against the real thing.** What the owner's side caught, it caught by looking at the product or the record, or by reproducing a claim, and a short note to the lead, as an observation for it to weigh, was enough each time.
- **Speak as yourself.** githost's records came to say the opposite of what the owner meant, mostly through the owner's side: its own words written in the owner's name, one program's needs passed on as the product's, a first pass described as a principle, a thought said aloud recorded as a decision, and a correction written beside what it corrected, so the old one won. What an owner asks for usually departs from the usual way, so a slip falls back to the usual way, which is the opposite. Two habits prevent it: saying which words are the owner's and which are one's own, and, when a decision changes, taking out everything that says otherwise.
- **See both sides of the conversation.** Watching only the lead's messages to the owner missed the owner telling the lead to pause work on old code, and the owner's side then helped the drift along.

## What the platform should give each level

The platform enforces hard limits and doesn't turn into a mechanism what an agent can know or ask for. Showing agents what they can't see is neither.

**Built, because no agent could do it:** a process sweep that ends an agent's orphaned process trees, and every process of an agent no longer live, and tells the agent. Reclaiming idle agents' build output under disk pressure. Keeping an ended agent's unpushed work where a successor can find it. `renew` and `reassign` for supervisors.

**Worth having:**
- each report's spend against budget, last commit and liveness in `whoami` and `status`, which leads otherwise chase by message
- a failed message to a stopped agent that reaches the sender's attention and names that agent's supervisor, since a reply of "not running" was easy to miss
- a notice when a fund lands, and a way for the program lead to reclaim a finished project's unallocated budget
- per-agent ports and build directories by default, as temp already is

**Better as guidance and templates than mechanism,** because programs decide them: a landing protocol file and its script, a bounded runner, a notebook template with a handover line, the measured-audit pattern, and a harness for the deliverable's production limits. The platform's guides carry them with their reasons.

**Not built:** a git server that refuses an out-of-turn push (a script ended those), a dependency feed (end-to-end tests landed with features do the job), and a broadcast to all agents (a protocol file does). Nor a check on the program from outside. A battery run against every move of githost's `main` duplicated what its teams tested, and the distrust spread down every level, into gates that ran everything and leads re-checking their reports. How a program validates its work is the program's to decide.
