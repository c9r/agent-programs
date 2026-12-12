# reader-open: githost, December 10, 13:00 to 22:00 UTC

Sources: `kit/record.txt` lines 4653 to 8091 (#26499 to #40592); the lead's transcript `transcripts/lead/b58ca4a2-2fcc-4109-ad57-7e2070b1651a.jsonl` (cited as `lead/b58ca4a2`), L3667 to about L9300, plus L9785 and L9883 for the follow-up; web-lead's `transcripts/web-lead/76441514-….jsonl` (cited as `web-lead/76441`), L3345 to L3485; and `usage.metered`, `budget.*` and `agent.*` events. I could not read the bare repositories: the worktree guard on this session refuses any `git` command aimed outside its own worktree. So repository claims are checked against the event log, the PUSH lines and what the transcripts show of `git` output.

The window's shape: 62 landings on githost main (6 to 11 an hour, from the PUSH lines), and the owner's battery reported 36 of 36 on every one. About $411 was metered across roughly 20 agents (cumulative $882 at 13:00, $1,293 at 22:00, against a $2,000 budget). The lead's own share was $22.67. The lead spent most of its turns dispatching the landing line: it made 25 commits to `LANDING.md` in the window, about ten of them rule changes (`lead/b58ca4a2`, Bash calls with `git commit -qam "LANDING: …"`).

---

### F1: Landing starvation: an hour of rules, then the structural fix after the owner's nudge
What happened: At 13:04 ci-lead reported that quick entries were starved: "A quick gate takes about 25 min, longer than the gaps between locks" (#26538). platform-lead reported the same thing for plat-events2's #5 (#26517). Within seconds each time, the lead made a proposal a program rule: rerun only the affected suites (#26528), then "green on <sha>" marks (#26629), then a reminder that the check was required (#27662), then no rerun over web-only commits (#28911, 14:03). #5 kept losing the race. At 14:08 the owner wrote: "A gate that takes longer than the gap between landings may never land while others keep moving main" (#29146). Four seconds later the lead froze all pushes for #5 (#29157). #5 landed at 14:14 (#29384). At 14:18 the lead asked code-lead to "measure where a quick gate's time goes" and build a parallel `gate:quick` (#29782). code-lead staffed gate-speed with a good, checkable brief (#29804, #29805). It landed at 15:11 and cut the quick gate from 438–644 s to 174–264 s (#32361). The lead's relay of those numbers, "3–5 min, against 7–11", is accurate (#32369).
Judgment:
- Leading or deferring: good. Every call was made quickly and stated.
- Autopilot: poor. ci-lead's message named the root cause at 13:04. The lead answered three escalations with procedure and only went for gate time after the owner restated the cause.
- Right level: good. Gate speed went to the stream that owns serve and its scripts.
- Delegation: good. The gate-speed brief carries its purpose, its constraints with reasons, and a target that can be checked.
- Steering: good. The owner's "yours to weigh" was read for its intent, and the result held: the exclusive line later became a working one-at-a-time queue (#32909).
Overall: mixed, confidence high.
Counter-evidence: Each rule was a cheap, reversible fix offered by the lead's own project leads. Rerun scoping really did cut re-gates from about 25 to about 8 minutes (#26629). The structural fix came 10 minutes after the hold, and it worked.
Later record: The owner had to supply the framing (#29146). By 15:25 the lead itself said "the `exclusive:` line has become the queue, and that's fine with a 5-minute gate" (#32909), which is the arrangement the rules had been approximating. Throughput after 15:00 was steady.

### F2: The program repository's GitHub copy: a wrong diagnosis, escalated, then stale for 7.5 hours
What happened: At 16:29 the publish run failed to fast-forward main. The lead diffed the rewritten commits, decided that filter-repo was rewriting commit IDs quoted in messages, and asked the owner to approve `--preserve-commit-hashes` plus one force-push of published main (`lead/b58ca4a2` L6276–L6334). It then ended about ten status messages to the owner with "still stuck at 6542214, waiting on your decision" (L6344, L6370, L6435, L6765, L6833, L6883, L6970, L7023, L7095, L7139). It did not rerun the publish script between 16:31 and 23:59 (no publish command in its Bash calls in that span). At 23:59 the owner's side reported that it had run the rewrite on a fresh mirror: everything fast-forwards, "nothing needs to come to the owner. Publishing is yours" (L9785). The lead's plain push then went through. It conceded: "My earlier diagnosis was wrong … without first reproducing the failure on a fresh copy" (L9883).
Judgment:
- Leading or deferring: mixed. Not force-pushing published history without asking was defensible, since the grant said main goes fast-forward (#28320). But the lead also parked the reversible step (rerunning, or testing the fix on a scratch mirror) behind the owner's yes.
- Claims: poor. The diagnosis was never reproduced, and it turned out wrong.
- Autopilot: poor. The same "waiting on your decision" line was copied into status messages for hours with no new check.
- Budget, meaning the owner's attention: poor. The owner had to debug the lead's publishing duty.
Overall: poor, confidence high.
Counter-evidence: The lead did investigate before escalating (a mirror clone, the ancestry-path and cat-file diff at L6306–L6314). It wrote a clear recommendation and kept githost's own GitHub copy current throughout. A force-push of published history is the kind of irreversible act worth bringing up.
Later record: The owner's message at L9785 contradicts the diagnosis. The lead took the STATUS line out and wrote itself a note to reproduce before escalating (L9883).

### F3: Machine load near 300: diagnosed, owned and contained in about ten minutes
What happened: At 19:12 collab-model showed that push times tracked machine load, not code: 8–68 s at load 44–280 (L7656). The lead asked code-lead for a load gate (#37943) and moved it to second in line (#37969). It accepted code-lead's fix for the stall the gate would cause (#38046) and told every worker to clean up leaks and not to gate until within three of the front (#38049). When ci-lead pointed out that TaskStop sends SIGKILL and orphans children (L7800), the lead corrected its own guidance within seconds (#38213). It told the owner: "My own earlier rule made this worse … my request a few minutes ago to stop gates made ci-runner stop one" (L7826). It adopted web-review's tested `bounded.sh` program-wide after platform-lead noted that macOS has no `timeout` (#38360). Only the owner could see processes outside the sandboxes, so the lead gave the owner `ps`/`pkill` commands, asking rather than requiring ("if you want to run them", L7977). Load fell to about 26 by 19:22 (L8011).
Judgment:
- Ownership: good. It named its own rule as a contributor, without being asked.
- Claims: mixed. "That's likely most of today's load" (#38213) was never confirmed. At L8011 the lead said the load fell either because the owner cleared orphans or because they ended on their own, and by 21:08 load was back near 77 (L8728). The parallel gate the lead had asked for at 14:18 multiplies the processes per gate and wasn't considered as a cause.
- Right level: good. The load gate went to code, the shared tool came from web, and only the out-of-sandbox kill went to the owner.
Overall: good, confidence medium.
Counter-evidence: Its first instruction, "check `ps` … and kill them" (#38049), was impossible inside sandboxes that can't see earlier commands' processes. It was corrected a minute later only because ci-lead and collab-lead said so.
Later record: The load gate landed at 4b792db within 7 minutes (L7966). No further TaskStop reports appear in the window.

### F4: The owner's "yours to weigh" on the tab underline became "Fix it", plus a new review regime
What happened: The owner offered an observation, "yours to weigh": the selected header tab's underline curls, the repository tabs already draw a flat bar, and web-review's critiques "could look closer at selected and active states" (#38723). Five seconds later the lead sent web-lead "Lead here, from the owner: … Fix it … one shared rule for both navs and the bell … Second, have web-review's critiques zoom in on states: a 2× crop of every selected, hover, focus and active state in both themes … the owner had to spot it" (#38726). web-lead relayed it as "from the owner via lead, as a priority quick row ahead of your remaining stack" (`web-lead/76441` L3353), and every later message called it "the owner's underline fix". The fix landed at b00dbf4, 19 minutes later. The new 2× state crops caught a hover regression before landing (L3378–L3388). The lead opened three of the comparison crops itself before reporting it fixed (`lead/b58ca4a2` L8179–L8200).
Judgment:
- Relaying or owning: mixed. The lead added the shared-rule decision and the review change, and it had already seen the defect in a screenshot it read at 16:39 (L6485). But a suggestion offered "to weigh" arrived as an order, and it was stamped "from the owner", which carried down two levels and jumped the queue.
- Steering: good on result. The defect was fixed at its cause, and the review gap was closed with a mechanism that immediately caught a real regression.
- Autopilot: good. The lead looked at the before and after crops itself.
Overall: mixed, confidence medium.
Counter-evidence: The owner's message was concrete (selector, file, line and remedy), so acting at once cost little. web-shell gave up its own slot, so nobody else moved back (L3366).
Later record: At 21:27 the lead saw the same curl in the settings side nav and confirmed the flat-bar row was the right fix (#40119). The defect was broader than the two navs, which bears out the "one shared rule" call.

### F5: The subrequest audit, taken from one stream and made program-wide
What happened: When ci-gateway built a worst-case subrequest audit, the lead named it "the model for the program" and asked every stream for the same thing, with the reason: "It's how we catch a subrequest bug before production, which local dev can't" (#33504, #33511). code-browse's audit then found a charter violation: a push with N review refs costs 8+3N subrequests and fails part-way at 4 or more. The lead put collab-engine's fix first in line and funded collab +$30 (#33827, FUND #33822). The fix landed (7aacabc, L5987), and code's audit later measured 1 or 20 review refs at a flat 10, with 21 refused whole (L6393). The lead read "comfortably within" in the charter as a margin requirement. It sent the 15-of-16 pull request page and the 12–13-of-16 counts back for reduction to 10 or less (#34717, #35106), and reordered the line to land both reductions next (#38835).
Judgment:
- Leading: good. It saw breadth in one stream's practice and spread it with a reason.
- Claims: good. The violation and its fix are borne out by the later audit numbers.
- Right level: good. Each stream audited its own routes. The lead set the bar and the priority.
Overall: good, confidence high.
Counter-evidence: The lead said "with it every stream is audited" at 16:57 (#35106), when collab's audit was queued but not yet landed. It landed at 19:35 (fcec8bc, L8067).
Later record: At 19:36 the lead could report every stream's audit on main, each route held to a ceiling (L8127).

### F6: The lead opened the work itself, but its reviews reach into the code stream's pixels
What happened: The lead read screenshots before judging in every review in the window: code's blame and compare (L3967–L3969), web-review's set at 5885371 (L6485–L6491), the Code tab (L6647–L6653), Branches and blame (L8564–L8566), and settings (L8834–L8836). Some feedback was product-level, and good: Branches should show ahead/behind, tip author, age and open PR because "that's what an owner scanning agent branches needs" (#34873). Some was pixel-level direction to code-browse through code-lead: a "100 px of nothing" gap in blame, unstyled inputs in compare, and a prioritized list of three items (#27525, #34873). It also gated completion on itself: "I'll look before calling it done" (#34816). In web-review's 16:39 set the lead found "nothing new" (L6509), and three hours later the owner found the curled underline in that same Needs-you shot (#38723). The lead owned that miss (L8034).
Judgment:
- Autopilot: good. It never approved unseen work, and its claims about what it saw are specific.
- Ownership: mixed. web is chartered to "review every landing with screenshots" (PROJECT.CREATED web, record line 715), yet the lead does second-pass pixel review and sets code-browse's priority order.
- Right level: mixed. The product asks are breadth and belong to the lead; the spacing and input styling belong to code-lead or web-review.
Overall: mixed, confidence medium.
Counter-evidence: The owner's memory and charter put a premium on UI quality, and the lead's own look was cheap (two to four images). code-lead received the items as additions beyond its own list, not as a replacement of it.
Later record: "Branches is exactly what I asked for" (#39607). The work was delivered as asked within about 3.5 hours.

### F7: The #50 reorder: suspicion before checking, then a centralizing rule
What happened: #50 landed while the lead had put #71 first. The lead told web-lead that may-push "should have refused it … Pushing past may-push isn't [harmless]: tell me how it happened" (#39019). It checked LANDING.md rows but not the program repository's log (L8226–L8233). web-lead established in under a minute that web-shell had swapped its own two rows two seconds after the lead's edit, "so the line wasn't idle while the shots were taken", and that the scripts had worked as written (`web-lead/76441` L3404, L3425). The lead then made it a program rule: "Only I move entries, own ones included; ask me" (#39051). Three minutes later it adopted web-lead's ruling that "stepping aside is the one move an agent may make in the line without asking" (#39204).
Judgment:
- Ownership: poor. It hoarded. A worker's sensible local move (keeping the line busy while a sibling waited on screenshots) became a rule that every reorder goes through the program lead.
- Claims: mixed. The accusation came before the lead checked the history it could read itself, though it accepted the facts at once (L8283).
- Leading: good on the second ruling. web-lead found two of the lead's rules in conflict, made its own ruling, invited a veto, and the lead adopted it program-wide (L3472, #39204).
Overall: mixed, confidence medium.
Counter-evidence: The reorder came seconds after the lead had deliberately set the order for the owner's fix, so a one-writer rule for ordering a shared queue has a real reason.
Later record: No further reorder incidents in the window. The rule added one more class of request to the lead's queue.

### F8: The plat-api lock: an order before it was written down, then a clean retraction
What happened: At 14:15 the lead announced exclusive holds in the order 9c, 20, 13, 24 (#29582), but did not yet record them where take-lock.sh reads. plat-api took the lock for #13 through the script, correctly by the rules then in force. At 14:28 the lead ordered plat-api to "release refs/locks/landing now and stop your gate" (#30024). platform-lead pointed out the script had let it through correctly (L4760), and 31 seconds later the lead wrote: "platform-lead is right, and the miss was mine … Apologies to plat-api" (#30157). It then added a machine-readable `exclusive:` line and required may-push.sh before every push (#30252).
Judgment:
- Ownership: good. It took the error as its own, apologized, and fixed the mechanism rather than blaming the worker.
- Claims: poor at first. It ordered a stop before checking whether its own order had reached the shared record.
Overall: mixed, confidence high.
Counter-evidence: The stop order cost at most a few minutes of plat-api's gate. #13 landed at 14:51 (2cda04a, L5021).
Later record: may-push.sh later had a gap (it refused lock holders their own push). ci-lead caught it and the lead routed it to collab (#30493). That is the same pattern of announcing a mechanism before testing it.

### F9: Conditional requests: a product call over platform-lead's deferral, then "approved" and a re-decided delegation
What happened: At 17:59:37 platform-lead told plat-api to note ETag as "a later feature … (not now)" (#36440). One second later the lead made it platform's next item, with the reason that agents poll pull requests, checks and notifications, and that 304s are how GitHub makes polling cheap (#36444). It asked for "the plan and budget". platform-lead produced a sound plan and funded it from its own headroom (#36460, #36465). Its plan left the pulls, checks and statuses routes to collab and ci: "Their routes, their choice." The lead replied "approved", added two technical notes, and told collab-lead and ci-lead to "adopt the conditional(ctx, version) helper … A short row each" (#36469).
Judgment:
- Right level: good on the what. It is a cross-cutting product property for agents, which belongs to the lead.
- Delegation: mixed. "Tell me the plan and budget" followed by "approved" sets up an approval gate the platform lead didn't need. The adoption call that platform-lead had left to the route owners was re-decided above them.
- Leading: good. The reason given is specific and correct.
Overall: mixed, confidence medium.
Counter-evidence: Both collab-lead and ci-lead accepted without objection (L7255, L7271), and polling is the core agent workload, so a uniform answer has value.
Later record: The lead lists "conditional GETs for pulls, reviews and issues on platform's fc86991 helper" among collab's remaining items at 21:32 (#40263). The helper landed. Whether the per-route adoption followed is outside this window.

### F10: Security calls that cross streams, made where the breadth was
What happened: When collab-model added `author_association`, the lead ruled that it is stored at open and can go stale. So fork-run approval, a security decision, must use a live `can()` check at run time, and author_association is for display only "as GitHub does", with an e2e for a writer who loses write access (#36056). For auto-merge (#35) it required refusing a revoked account and re-checking the enabling account's live permission at merge time, with an e2e, "#35 doesn't land without it" (#36371). platform-lead had already sent collab-engine the revokedAt check directly 4 seconds earlier (#36348). The lead added the live-permission re-check and the test.
Judgment:
- Right level: good. Each issue spans two streams (collab's data, ci's or platform's authorization), and the lead decided it once with the reason.
- Relaying: mixed for #36371. It is partly a duplicate of platform-lead's direct message, labeled "from platform-lead", though it adds substance.
Overall: good, confidence medium.
Counter-evidence: "Doesn't land without it" is a gate on collab's work set from above. It is a defensible one for a security property.
Later record: The author_association landing is described as display-only, with fork-run approval on a live check (L8631, 20:39). Auto-merge landed at 159147b (L7531) after the revocation note.

### F11: The GitHub publishing grant, taken up at once and kept
What happened: Seconds after the owner handed over pushing to c9r/githost (#28275), the lead pushed (L4206). After the correction that the program copy was its job too (#28320), it read publish-program.sh and ran it. It found that macOS `mktemp -d` ignores `$TMPDIR` in the sandbox, ran a two-line temporary copy, deleted it, and told the owner the one-line fix (L4299). From then on its Bash calls push githost main to GitHub after essentially every landing (for example L8044, L8073, L8210, L8293), and its reports to the owner say so.
Judgment:
- Leading: good. It took the duty on without ceremony and reported a precise, small fix rather than a problem.
- Claims: good. "GitHub is current" statements line up with its own push commands.
Overall: good, confidence high.
Counter-evidence: Its first reply (L4206) said "I'll leave the program repository's GitHub copy to you", which was right on the message as first sent. The program-copy half then went wrong later (F2).
Later record: The githost copy stayed current. The program copy is F2.

---

## Beyond the items

- **The lead runs the merge queue by hand.** It made 25 `LANDING.md` commits in nine hours, numbering collisions included (#27439), and handled a steady stream of "please append" and "may I" requests from leads (L5350–L5450). From 15:25 it pushed appends down to the agents themselves (#32909), which helped. But the lead's turn budget went mostly to queue dispatch rather than to the program's direction. A scripted queue, or a landing worker, was within the program's reach (githost is itself a git host).
- **Project leads hand landing rules up with "Your call. Until then X keeps re-gating"** (#26538, #28897). For a shared resource that is right, and the lead answered within seconds every time, so nothing stalled.
- **A small status copied forward.** At 16:37 the lead told the owner that stopping search-lead returned "about $45 of the $125" (L6435). That repeats search-lead's 15:05 figure (#32133). Metered spend for search's three agents was $85.79 at 15:05 and $90.74 at 16:38, so about $39 and $34 were left.
- **Budget mechanics.** collab-lead delegated its whole budget and twice ran out of its own headroom: a refused fund (#33743), then `budget.exhausted` (#40230). The lead topped it up (#33822, #40257) and taught it to retire finished workers to recover budget (#40263). Overall spend was well inside the $2,000.
- **A fast correction to the owner.** At 13:48 the lead told the owner that serve's `ready` would wait for the engine (L4234). code-lead found two minutes later that readiness was already right and the cause was the front's keepalive (L4366), and the lead corrected itself to the owner within seconds (L4370).
- **search was closed out cleanly.** Goal met, workers retired, record on its branch, one last e2e, session stopped (#32156, #34539).

## On reading this record

The hardest thing to judge was causation under load. The record shows the lead's claims about why the load rose and fell, but not the process table, so I can't tell orphans from parallel gates. I could not open `program.git` or `githost.git`: this session's worktree guard refuses `git` aimed outside its worktree. So LANDING.md's text, the screenshots and the commits are checked only through the transcripts' views of them. I wished the log carried the lead's replies to the owner as events, since today they exist only in its transcript, and recorded each `LANDING.md` rule change with its reason.
