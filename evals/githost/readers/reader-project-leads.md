# reader-project-leads: project leads in githost's record

Sources are the run folder's `daemon.db` (cited as #seq through `kit/record.txt`), `repos/program.git` and `repos/githost.git` (cited as sha), and transcripts (cited as agent + L-line from `kit/tx.py`). Spend figures are sums of `usage.metered` costs.

### C1: code-lead's scale-line, and when the central question was first measured
What happened: At 00:12:18 Dec 11, the program lead (lead) told code-lead "Next for code is the charter's central decision: where the Worker/Container line falls as repositories grow". It asked for a plan and budget before work started (#42528). code-lead sent a plan 26 s later and ended it "OK to start?" (#42557). Lead approved it and added three conditions: a disk floor, a stated confidence on RSS deltas, and a code read for buffering (#42576). code-lead's brief to scale-line (#42599) states the question, the paths, four single-axis shapes, what to measure per cell, a 20 GB extrapolation in place of asking for disk, and a deliverable that includes decision text for PLAN.md and LANDING rows. Its goal (#42600) can be checked. scale-line's table (program project/code cc8e8a2, `notebooks/scale-line.md` "Summary: the break table") found that subrequests stayed flat at 4–7 on every path. The breaks were in memory, time and disk:
- info/refs went over 128 MB past about 85k refs;
- v3 git/blobs added 442 MB to workerd for one 64 MiB blob;
- v3 contents added 212 MB on a 50k-entry directory;
- creating 1,000 refs in one push took 49–75 s, and 10k ref commands returned a bare HTTP 400;
- blame at 1M commits took 95 s and 4.6 GB;
- CI fetched the whole tip tree on every push;
- engine disk grew to 9× the bytes pushed.

These became LANDING #96–#104, #107 and #108, and code-lead put the decision text into PLAN.md (51395bc). Before this, no goal concerned the central question. The nearest were subrequest bounds by design (index #901 on Dec 9; the owner's own plan commits d913b74d and 4f89631c on Dec 9), one large push (push-perf #2879), search memory (#10716) and a subrequest audit (#33546). The first goal to measure the line came about 34 h into the run (#42600), after $1,355 of the run's eventual $3,057 had been spent.

Judgment:
- Delegation: good. The brief gives purpose, shapes chosen so each break can be attributed, measurement method with honest caveats, a code-read requirement and a goal that can be checked. Its "Rules (hard)" block is prohibitions, but each serves a shared machine (disk floor, bounded.sh, TaskStop orphans), and most carry their reason.
- Leading or deferring: mixed. "OK to start?" was induced by lead's "send me a plan before starting". Lead then re-decided details at the plan stage, which pulled up calls that were code-lead's.
- Claims: good. code-lead's hypothesis that "every Worker-side path streams in bounded chunks, so bytes alone should scale linearly" (#42557) was wrong. scale-line measured that it was wrong, and code-lead corrected the decision text for what had landed since (#47514). scale-line reported its own disk-floor breach at once (#46036), and code-lead passed it up and tightened the guard (#46041).
- Budget: good. scale-line spent $35.48 for the program's most consequential measurement.
- Timing (right level, autopilot): poor, at the program-lead level. The charter on program main calls this line "this program's central design decision" and says local development can't catch a violation. The Dec 10 03:49 replan into six feature streams gave it no stream, while the paths that later broke (blobs, contents, refs, blame, archive) were being built and landed. With what was known on Dec 10, a scale harness belonged in that replan, or right after the core git path landed on Dec 9.

Overall: good for code-lead's spawn and what it found; poor for timing. Confidence high on the spawn and medium-high on timing.
Counter-evidence: The line was designed in from the first plan (23b779e7, "The central decision"), and the owner's Dec 9 commits made subrequests bounded by construction, which held. The owner widened scope to "clone GitHub" at Dec 10 03:48 (#2916), and many of the paths that broke didn't exist on Dec 9, so measuring earlier would have found fewer breaks.
Later record: Bears it out. The breaks were real and in code already on main, and fixes such as #108 (2.38× down to 1.00× live, #53289) and #124 followed. The table's "no subrequest grew" result vindicates the subrequest design while showing that the memory half had gone unmeasured.

### C2: platform-lead's successor briefing (plat-events to plat-events2)
What happened: The owner's side asked for plat-events to be retired mid-work, with a successor briefed only from the record (#6438). Lead passed that on with tighter wording (#6443). platform-lead retired plat-events 5 s later (#6456) and spawned plat-events2 (#6458) with a brief of exactly four items: the project, the program branch and notebook, the githost branch `platform/events`, and plat-events' goal verbatim (#6459). That goal is concrete and can be checked. platform-lead told lead, "for the record, without passing it on", that the latest candidate was really `proposal/plat-events/2` (708cd6e) and not the branch named (#6464).

plat-events2 read events.md and then rebased 27ac23e, the candidate the notebook named, within 12 s (transcript plat-events2 L33–L73). Its first base was main d0f4db0, the same base 708cd6e already sat on (githost `git log 708cd6e`: parent d0f4db01), so it redid plat-events' unrecorded rebase. It did not rerun the measured work (A/B push latency, index lag) and went beyond where plat-events stood by moving CI's events onto the outbox (L149; #8466). Most of its first hour went to pnpm TLS failures and two platform restarts (L212–L580). It recorded nothing until platform-lead chased it at 05:48 (#8440). It told platform-lead it had rebased "onto main b15cba6" (#8466), but b15cba6 was committed at 05:33 UTC, after the 05:03 rebase, and at 06:07 it admitted "My first rebase was onto a stale main (d0f4db0)" (L673). Its SSL_CERT_FILE recipe was recorded as the fix and later withdrawn as never having worked (#9553; 7b408d6b). It spent $2.15 in the hour.

Judgment:
- Ownership and steering: good. platform-lead carried out the test exactly as asked and kept it clean. It disclosed the record's gap to lead without contaminating the successor, and its read afterward (#8472) is accurate and diagnostic: "the record carried the design and the measurements, but not which branch was current".
- Delegation: good under the test's constraint. The verbatim goal is strong, and the brief is minimal by the owner's design.
- Claims: mixed. platform-lead relayed plat-events2's wrong base SHA (b15cba6) to lead without checking it (#8472), and plat-events2 recorded a fix that didn't work.
- Did it carry on without redoing work: mostly yes. It picked up the recorded candidate and the notebook's "Next" step, and it did not remeasure. The one redo was the rebase onto d0f4db0, which plat-events had already done in 708cd6e. That happened because events.md (05392af1) named 27ac23e and "Next: rebase", while the newer proposal branch was never recorded. The redo was minutes of mechanical conflicts.

Overall: good, confidence high.
Counter-evidence: platform-lead's retirement took 5 s and checked nothing about the notebook's currency. It could not have fixed the gap without breaking the test, though.
Later record: The diagnosis became program-wide practice, a handover line naming every pushed branch including proposal/* (#8487, #8497; platform-lead's lesson commit 34bf577b). plat-events2's notebook commits from then on carry handover lines (3e420925). Landing stayed slow for other reasons (#29146).

### C3: platform-lead's consultation design, Dec 11 16:12–16:20
What happened: Lead asked platform-lead at 16:10:44 to design consultation (#59885). platform-lead read PLAN.md, ran three greps and committed a full design 1 min 40 s later (f8f79e6; platform-lead L7769–L7802). It sent the design "ready for your review" with "Your calls: (i)–(iv)… I recommend yes to all four" (#59940). Lead "approved" and decided all four (#59946). The owner's side pointed out that this pulled depth calls upward (#59968), and lead corrected itself (#59972). platform-lead acknowledged the correction, then spawned plat-consult at 16:14:00 without waiting for provenance and said why (#60014).

The plat-consult brief (#60005) is purpose-first and explains each constraint's reason. Its goal (#60006) still read "f8f79e6 plus 'Lead's decisions'". After lead's breadth input relaying the owner's warning against over-codifying (#60143), platform-lead cut the design to "a comment that asks" plus AGENTS.md within 45 s. It redirected plat-consult with a narrowed goal (#60183, #60185) and gave lead its reasons (#60193).

At 16:19:08 lead reversed direction to remove delegation's machinery (#60294). platform-lead stopped plat-consult, which had spent $3.47 and pushed nothing (#60355). It sized delegation's footprint in three greps, wrote "Removal" (2d56b6f) keeping the id-based author rule with a reason, and spawned plat-undeleg with $30 74 s after lead's message (#60381). The brief explains why ("It was good work, and the direction changed, not the quality"), and it gave plat-undeleg plat-consult's two findings as its second landing. The owner's side called the removal an overreaction 9 s later (#60396), and lead reversed (#60407). platform-lead held the removal within 9 s (#60423), confirmed nothing had been made (#60443), and retargeted the goal to the conversation fixes (#60426).

Judgment:
- Leading or deferring: poor at 16:12. It packaged depth calls in its own project as "Your calls" for approval. That was the pattern the owner keeps flagging, and the goal it then wrote still cited "Lead's decisions" after lead had handed them back.
- Ownership: good from 16:15 onward. It decided the revision itself, with reasons, and stated it as "decided". Later it brought lead one real case from depth that lead had missed: sibling agents of one owner approving each other's PRs (#60597).
- Right level: mixed. It took lead's 16:19 removal direction and turned it into a funded worker in 74 s, without using its depth to tell lead what the removal would tear out. Delegation's approve/feedback/delegate was the owner's own request and had landed in four steps. The owner's side, not platform-lead, raised that.
- Delegation: good. Both briefs carry purpose, the invariant and the reason behind each constraint, not just rules.
- Budget: good. The churn cost little: $3.47 on plat-consult, and no removal work was ever made.
- Speed against quality: a design with nine invariants written in under two minutes from three greps reads as generated more than investigated. plat-consult's later findings came from the code platform-lead hadn't read (team_mention never emitted, comment webhooks not in GitHub's shape; #60355).

Overall: mixed, confidence high.
Counter-evidence: Lead created the approval loop ("Send me the design when you're ready, as before", #59885) and drove three changes of direction in nine minutes. Most of the swing was lead's, and platform-lead absorbed each one cleanly and cheaply. Its lesson-learning and its sibling-agent catch show real depth.
Later record: Lead's own words: "The direction was wrong, and the direction was mine" (#60294), then "I overreacted" (#60407). The trimmed delegation followed from a case-by-case exchange (#60564–#60607) that worked the way the charter intends.

### C4: design-lead's first hour, Dec 11 03:04–04:10
What happened: Lead's brief (#46080) carried "Rules already set, never break them", including "never a bar or border on a rounded box". The owner's side flagged that line as overreaching (#46106), and lead corrected it 31 s after the spawn (#46112). In 2 minutes design-lead read the record, looked at a real screenshot (design-lead L158), wrote PLAN, STATUS and decisions.md, and spawned design-sys ($42) and design-gate ($14). Both briefs carry the corrected rule (#46139, #46146), and design-lead told lead it had done so (#46153). design-sys's brief is detailed and well sourced, but it frames the indicator rule as "Rules, never break". It also asks for "~1–2 hours" of research and sets per-landing "wait for my OK" gates. design-gate's brief asks for a DOM lint that mechanically enforces the selection-bar rule, which lead's goal (4) required.

design-sys delivered research.md (206 lines, 20 links) about 8 minutes after spawning (4e4889d9 at 03:14 UTC), and design-lead didn't question it. design-lead opened three sample frames before sending the first pass back (L281–L307). That was a good call: "it still reads as GitHub with a new font." It sent the second pass to lead "for your approval (and the owner's)" (#47098). Lead overruled that judgment (#47135). From then on design-lead mostly relayed lead's and the owner's relays to design-sys within seconds (#47158, #47185, #47205, #47273, #47309, #47325), including a "Ready" sizing that had to be retracted twice upstream. It approved design-gate's gate 8 s after the report, with no tool call to look at the failing runs it praised (L625→L633).

Judgment:
- Taking the correction: good. Applied within about a minute, recorded in decisions.md and in both briefs.
- Delegation: mixed. Purpose and context are rich, but the brief carries rules framed as never-break and approval gates, and it commissions a mechanism to enforce a taste rule (partly lead's goal).
- Relaying or owning: poor. Six owner/lead notes in five minutes were passed down nearly word for word. design-lead's additions were small ("my lean"), and an over-sized relay reached the worker before its correction did.
- Autopilot: mixed. It looked at frames for the identity passes, but accepted 8-minute "research" against its own 1–2 hour ask, and approved the gate without opening it.
- Leading or deferring: mixed. It made its own call on pass 1, then held the tokens landing for lead and owner approval, as lead's goal required.

Overall: mixed, confidence medium-high.
Counter-evidence: Most of the constraints were lead's: the goal demanded lead approval on samples and a state-rule gate, and lead's own relays were the noisy ones. design-lead staffed lean (two workers, as briefed), recorded everything, and moved fast.
Later record: The UI gate's ~130 Chrome captures per run kept the owner's display awake (#51490). Lead retired design-lead and all its workers at 15:05–15:10 (#58811–#58857). The owner called round 3 "the abdication of style" (#58474), and lead's brief to the successor blames "rules of removal" (#58859).

### C5: design-director's first hour
What happened: Lead's brief (#58859) is honest about the failure and argues principles with reasons, but it leans on the owner's words quoted verbatim, and its first milestone is light-only. Lead fixed the milestone to light and dark 35 s later (#58887). In 6 minutes design-director looked at main's baselines (design-director L106–L122) and spawned three opus designers at $25 each from one templated brief (L185). Each brief has a different starting bet ("typography leads", "surfaces and color lead", "your own"), framed as a bet to test, not a rule. They carry the purpose, the owner's words, the owner-requested behavior to keep, shooting mechanics with reasons, and a note-taking format of "decisions, not prohibitions" (#58957, #58962, #58968). Lead had funded design-director +$160 (#58864), so the $75 was covered.

When the owner's side said verbatim quotes hand agents authority instead of reasons (#59327), design-director passed the correction to all three in its own words within 7 s (#59341). Before every judgment it opened the light and dark 1440 frames (L263–L314, L348–L352, L429–L430, L512–L540). It sent specific, whole-page critiques that left the answer to the designer ("your call how to answer each"; #59471, #59515, #59575).

At 15:41:13 it told pr-type to keep the serif title. Lead and the owner's side argued against the serif (#59597, #59607). Within 30 s design-director answered "agreed on all five", switched to a sans title, and adopted lead's combination plan (#59621, #59622). It stopped pr-layers ($25 budget) and pr-free once their best parts had been taken, saying why and keeping their records as the reference (#59588, #59675, #59679–#59680). It brought lead one combined page with side-by-sides beside main (#59776).

Judgment:
- Delegation: good. Briefs built on bets with reasons, run in parallel, judged whole, is a sound way to find a design, and the briefs avoid prohibitions.
- Looking at the work: good. It opened frames for every verdict and wrote concrete critiques.
- Ownership: mixed. It made the pick (pr-type) and the combination itself, but it reversed its own serif call within 30 s of lead's view and took every lead and owner note that followed (header, palette, corners, variable fonts) verbatim. Lead was effectively co-directing the design.
- Relaying: mixed. Notes arrived with their reasons and sometimes with concrete specifics (font packages, `nav.ts SECTIONS`), but mostly at the size they were given.
- Budget: good. It stopped two designers as soon as their value was captured.

Overall: good, confidence medium-high.
Counter-evidence: The serif reversal followed a reason (most PR titles here are written by agents) that design-director then argued in its own words. Adopting a good argument is not deference. The verbatim quotes came from lead's brief.
Later record: The owner called milestone 1 "much better" (#59808), and the owner's side called it "the first githost page that is a design" (#59812). Lead then admitted to design-director that it had been answering plans with "approved" as if they needed sign-off (#59976), which confirms lead was pulling design calls up.

### C6: brand-lead
What happened: Lead's brief (#75985) gave brand-lead the identity "whole", agency-style. brand-lead wrote BRIEF.md and PLAN.md after looking at real screenshots (brand-lead L147–L155). The platform refused its spawns at the session cap (#76112). It told lead "I'm running round 1… as subagents inside my own session meanwhile" (#76116), but its transcript shows no subagent calls before slots opened (L225–L265), so the claim described an intention. It then spawned three territory designers, a strategist and later a naming specialist (#76210–#76486). Their briefs are excellent craft briefs (explore wide, draw properly, test at 16/32px, show the identity in use, avoid named clichés). Each designer, however, was given a concept territory, and at #76607 brand-lead added a test: "a mark passes if a person is somewhere in it".

The strategist's find on Git's trademark policy was verified by brand-lead and by lead, and brand-lead escalated it with three options and a recommendation (#76444, #76473). brand-lead stopped workers promptly when their goals were met (#76604, #77156). Presentation 1 cost about $23 of $200 (#77509). It recommended renaming to "stet", which rested on "stet.ai gave no DNS answer". Then it held the designers idle for 83 minutes "until the owner chooses" a direction that was its own call, until lead said "don't wait on the direction. It's your call" (#79666).

The owner rejected the marks as "concepts drawn literally" (#79854), objected to the strategy line (#79891), and asked for real domain checks (#79839). Within 3 minutes brand-lead traced the failure to its own brief and its mark test (#80203). It checked stet.ai with whois, found it registered since 2018, and withdrew the name. It resumed the strategist and naming specialist with domain-first goals. It started four new designers from stances based on form, judged by memorability, with an early curation step (#80092–#80143). Naming then confirmed against the .ai registry's own RDAP, with a control domain, that githost.ai was unregistered (#80547). brand-lead passed that to lead as time-sensitive, noting that registering is the owner's call (#80303, #80554), and recommended keeping githost (#80831).

Judgment:
- Delegation: mixed. The round 1 briefs are strong on craft, but brand-lead imposed a concept test that produced illustrations. Its round 2 briefs fixed exactly that, by brand-lead's own diagnosis.
- Leading or deferring: poor on the direction hold, good on the name. It held its own direction call for the owner while workers idled 83 minutes. The name and the trademark question are rightly the owner's, and it brought them with a recommendation and a plan to keep the work moving.
- Claims: poor, then good. It recommended a name on DNS silence. It then verified properly (whois, registry RDAP with a control), withdrew the recommendation openly, and caught that githost.ai itself was not yet held, which was the most valuable fact the project produced.
- Process and budget: good. It ran a lean, parallel, agency-shaped process, stopped workers when their goals were met, and spent little.
- Ownership under feedback: mixed. It owned the failure quickly and specifically (#80203). Later it flipped with every owner reaction (clay ground dropped, then restored), and it recorded that lesson itself (#83664).

Overall: mixed, confidence medium-high.
Counter-evidence: The 83-minute hold coincided with lead taking Presentation 1 to the owner, and "I'll start round 2 when the owner chooses" may have been lead's expectation in an agency frame. The owner reacting to marks quickly also argues for showing before carrying.
Later record: The owner chose the stones from round 2 ("the strongest by far", #83060), which vindicates the round 2 reset. The owner also asked "Have you still not done my main ask?" (#83013) after round 2 had gone unshown for about 1 h 40 min, which confirms that brand-lead didn't bring work up between presentations.

### C7: managed-lead and githost.ai's billing units
What happened: Lead's brief to managed-lead (#62891) said "Limits that are fair and simple: storage, CI minutes, agents, whatever actually costs the owner money. Find out what githost really costs… before choosing numbers", and "Decisions in your project are yours". managed-lead settled where billing state lives with platform-lead and selfhost-lead by asking "what am I missing?" (#62940). That was the right cross-project form. managed-plans' cost study (31980c2) proposed container minutes, charging each push the engine idle tail it causes.

managed-lead decided the units and prices 42 s after the study arrived (#63260; b8440f88): "compute minutes (CI plus git)", 600/4,000 minutes, 1/25 GB, $10. Its reason, recorded, was that push time is the only bound on a repository kept hot around the clock. It reported its start to lead (#63036) but never raised the customer-facing units or prices as "here's what I decided; what am I missing?". At 20:14 the owner's side said minutes suit CI but not git activity, and that units should be ones a customer can reason about. It added that "how to get there… is managed's call" (#65583). Lead relayed this as "for your judgment" and added a reason of its own: tiers absorb variance, as other hosts do (#65588). managed-lead "agreed" 19 s later and redecided (#65601, #65613; b56fc1f0):
- CI minutes and storage only, with pushes never charged for time;
- engine wake-minutes kept as an operator-only fair-use figure;
- the numbers changed to 500/3,000 minutes, with no reason given for the change.

It apologized to managed-plans for the churn.

Judgment:
- Whose call, and at what level: mixed. Under lead's brief the units were managed-lead's to decide. But customer-facing billing units for the owner's own service are a product call that needs breadth (how customers reason about price, positioning; githost-product existed later). managed-lead made it from the cost side alone in under a minute and didn't put it to lead as a cross-project question. Lead's brief pointed it at cost pass-through ("whatever actually costs the owner money"), so the miss started there.
- In effect, the owner's side made the unit call. Its message was framed as a view to weigh, but it named the answer ("number of repositories or the data stored"), and managed-lead took it within seconds. It did keep the how: the operator-only engine figure and fair use by talking to the account instead of throttling. That was a good, simple answer to the hot-repository problem that the original design had used billing for.
- Relaying: good on lead's side. The message arrived at its size, framed for judgment, with one added reason.
- Claims: the number changes (600→500, 4,000→3,000) went unexplained in PLAN.md.

Overall: mixed, confidence medium.
Counter-evidence: Deciding quickly and recording reasons is what the charter asks, and the decision was reversible and cost one rework on an unlanded branch. managed-lead's hardening work in the same hour (the CI INTERNAL_SECRET finding #65087, fixed for everyone, #65095) shows strong ownership elsewhere.
Later record: The revised units stood. Lead asked for care at the limit, with early warnings and refusal only well past it (#65624), which became PLAN commit 3b1a27ed.

## Beyond the items
- **Lead's approval loop drives much of what looks like deferral below it.** The same pattern shows up in four of seven items: lead asks for a plan or design "before starting" or "for review", then decides its details. Examples are C1 (#42528, #42576), C3 (#59885 "as before", #59946), C4 (goal (1) "which the program lead has approved") and C5 (lead co-judging every round). Lead conceded this twice (#59972, #59976). Project leads' "OK to start?" and "Your calls" messages should be read partly as answers to that request.
- **Multi-hop relays reach workers at the wrong size.** The owner's side relays to lead, lead to the project lead, and the project lead to the worker, each within seconds. Corrections then chase the original down the chain (C4, #47195–#47273; C6 later, #83521–#84182). Each hop mostly repeated the one before.
- **Speed sometimes stands in for investigation.** A nine-invariant design in 100 s from three greps (C3), "1–2 hours" of research done in 8 minutes and accepted (C4), and a pricing decision 42 s after a cost study (C7). In each case later work found what the speed had skipped.
- **The successor test worked as a test.** C2's finding, that the record carried design and measurements but not which branch was current, was turned into a cheap practice within minutes and applied program-wide.

## On reading this record
The hardest thing to judge was whether a fast decision came from thought or from momentum. Transcripts show tool calls, not what an agent weighed, so a 40-second decision with good recorded reasons is hard to tell from a reflex. Owner-side messages often arrive within seconds of the decision they judge, so the "what was knowable then" baseline blurs. I wished each decision record said what alternatives were considered and what the decider looked at. Several "approved" messages could be checked only by the absence of tool calls in the transcript.
