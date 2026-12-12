# reader-steering: five steers through githost's record

Sources: `kit/record.txt` (#seq), program.git and githost.git (sha), lead transcripts `df445fce…` (Dec 10), `b58ca4a2…`, `d7b9e29d…` and `c66da5ab…` (Dec 11), cited by L-line. Times are UTC. Program-repo commit dates print in -0800.

### E5: The reset to a clone of GitHub (Dec 10, 03:48–03:50)
**What happened:**
- At 03:48:43 the owner raised the budget to $2,000 (#2914). The new goal listed features (#2915), and the message said "Plan the whole, organize it into streams with their own branches and records, and run them in parallel" (#2916).
- The lead was already creating projects that mirror the list one for one: platform, collab, code, ci, search and web, at 03:49:18–29 (#2930–#2942).
- The correction arrived mid-turn at 03:49:26, as #2935/#2936: "disregard its list of features and how to organize the work… what that takes, in what order, and how you organize it are yours to decide." The lead's transcript has it at `df445fce` L1238. No later text in that turn acknowledges it.
  - The lead's next step pushed PLAN.md 665bcf0c (L1253). Its Goal paraphrases the disregarded charter wording ("everything people and agents use GitHub for"), and its Streams table is the owner's list.
  - The six leads were then briefed with those feature lists as goals (#2960–#2987).
- #2950 (the charter no longer says what agents need) got a real response 5 s later: "The charter no longer says what agents need, so the plan has to" (L1260), then PLAN 20ed2f1e, "What makes it suit agents". Four of its five points re-adopt the old charter's list (attribution, scoping, cheap reads, pulled notifications; compare program `1f16828:CHARTER.md`). It adds concurrency and machine-readable errors, and drops review.
- The lead's report to the owner (L1333) doesn't mention the correction. Nor does it say the stream split was the lead's own decision rather than the owner's withdrawn one.

**Judgment:**
- Reading: **poor.** The correction was about whose call the organization is. The lead carried the withdrawn list forward without visibly reconsidering it.
- Leading: **mixed.** It decided fast and staffed six streams at once, which suits a whole-product goal. But it never stated a choice that the owner had explicitly handed back.
- Reach: **good.** Every lead and the two running workers were folded in.
- Cost: **low.** About 2 minutes, and the work went ahead.

**Overall:** mixed, confidence medium.

**Counter-evidence:**
- Projects 1–4 (and probably all six, which went out in one batch) were created before the correction arrived. Disregarding the list would have meant tearing down work already sent.
- The owner approved all six projects at 03:49:28–39 (#2941–#2948), after sending the correction.
- Organizing a GitHub clone along GitHub's feature areas is a defensible decision of the lead's own. The fault is that the record shows no decision being made, not that the outcome was wrong.

**Later record:** I saw no owner objection to the stream structure on Dec 10 (owner messages #3045–#14671 are battery results and platform notes). The structure ran for two days.

### E1: "Needs you": name, stance and the three choices (Dec 11, 03:31–03:35, and after)
**What happened:**

The chain from the owner to the designers:
- **#47171 (owner's side):** relays the owner's words, then adds its own reading that this is about the page's stance and copy, "not just the nav label". The owner confirmed that reading a minute later (#47195: "The attitude is a big part of the problem").
- **#47179 (lead):** relays within 11 s and adds "my recommendation is 'Ready'… Choose otherwise only if you find a word that's clearly better". It also writes "'Needs you' becomes 'Ready' (owner)" into PLAN (program 10d51abc).
- **#47185 (design-lead to design-sys):** relays with "Nav label and page title: 'Ready'".

How "keep the structure" grew and was withdrawn:
- **#47195 (owner's side):** turns "what I've seen of a structure… makes sense" into "keep the page's structure and content".
- **Grew at each hop:** the lead made it "Change only the framing… Don't redesign the page's concept" (#47200), and design-lead made it "keep… exactly" (#47205).
- **Withdrawn 80 s later:** the owner's side corrected itself (#47254). The lead withdrew both the structure instruction and its own "Ready" recommendation within 6 s (#47262), and PLAN was corrected 2 minutes after it was written (c994554f). design-lead passed the correction on with a framing question: who opens the page, when, and what they want (#47273).
- **Outcome:** design-sys chose **"Overview"** on principle and explained why "Ready" is wrong: it "claims a state the page often doesn't have" (identity.md "The overview", program 62b3dfb). The rename landed on githost main as e0396bc at 11:57 (#56860) and survived the design reset (#61530).

The three choices:
- The owner's remark (#47298/#47301) was "there should always also be the option to delegate". The lead made it "a new piece of work… plan first" for platform-lead and added its own idea: "Standing delegation… This makes delegation real policy, not a button" (#47302). That came one minute after the owner warned "I don't want them to overgeneralize or over-extrapolate" (#47254).
- platform-lead sent a Decision-record design at 03:36:00 (#47343). The lead replied "approved as designed, and set as your goal" 10 s later (#47349/#47353).
- plat-deleg spent $26.64 and landed three steps: #110 7725b20, #117 2e861750 and #120 659665a1.
- At 12:20 the owner's side re-quoted "always" to push the third choice onto pages where it was missing (#57443). The lead then turned it into "the owner requires all three choices… always" (#57462).
- At 16:18 the owner rejected decision objects outright: "there shouldn't be decision and advice as separate things… don't add combinatorial mechanisms" (#60280, #60312). The lead reversed within a minute (PLAN 5ed68a99). plat-undeleg spent $13.86 removing it (landed by 17:25, #61844).

**Judgment:**
- Reach: **good.** It went to design and, for the mechanism, platform, and nowhere else.
- Size:
  - Name and stance: **mixed.** The lead grew "something like 'Ready'" into a default. Every hop grew "keep the structure". Both were corrected within minutes.
  - Delegation: **poor.** A remark about what a person is offered became data-model machinery, approved in 10 s.
- Reading: **good** for the stance, where design reasoned its way to a better name than the owner's example. **Poor** for delegation.
- Hold: **good** for Overview. The README and route names said "Needs you" until #61700 (17:08).
- Owner's side: **mixed.** Its first reading was right, its second overreached, and it corrected itself fast. Its 12:20 re-quote reinforced the machinery that was later removed.
- Cost: about $40 of direct spend on delegation built and then removed, plus collab-lead's and platform-lead's review rounds (#48437–#49379).

**Overall:** mixed: good on name and stance, poor on delegation. Confidence high.

**Counter-evidence:**
- The owner did say "always", and the owner's side said "How githost offers that is the program's to design". So designing a real mechanism was within the program's call.
- The delegation design was careful: no self-approval, standing rules at no extra subrequests, and a test that a chain of delegations can't launder authorship (#47353).
- The reversal at 16:18 can be read as the owner refining their own view, not as a misreading.

**Later record:**
- PRODUCT.md at 21:51 still says "delegation as landed" (program 7de2a6c), after it was removed. A small stale line.
- The owner's typed messages raise no complaint about the Overview name.

### E2: Borders on rounded boxes (Dec 11)
**What happened:**
- **The owner's remark (02:43):** "the left border on the your settings states shouldn't be on fucking rounded backgrounds either" (#72346).
- **The lead's brief (#46080, 03:04):** put it under "Rules already set, never break them" as "never a bar **or border** on a rounded box". The goal made it a gate: "fails a landing on… state-rule violations" (#46081). PLAN 622fc5d2 recorded "never a bar on a rounded box".
- **The owner's side (#46106, 28 s later):** caught the overreach. It pointed out that the line bans every outlined button and card, and narrowed the point to selection indicators: "Leave borders and outlines to design's judgment".
- **The lead's correction:** came 3 s later (#46112), still framed as "The rule is".
- **What design's workers received:**
  - design-sys got "**Rules, never break:**… a selection bar only on a straight edge… (borders on rounded buttons/fields/cards are fine and are your call)" (#46139 brief).
  - design-gate ($14 budget, $43.39 spent) was spawned to enforce "a bar on an element with border-radius" from the DOM (#46146/#46147). Its gate landed as #109.
- **What the owner said later:**
  - At 15:08: "never a bar on a rounded box is just wasted context… don't think of a pink elephant" (#72379).
  - At 15:59: "don't use borders on rounded edges. Just square off the edges… And no, don't go creating some stupid fucking rule about it" (#72395).
- **What the program did with the 15:59 remark:**
  - The lead relayed it to design-director 3 s later, with a reason and "judge where it applies" (#59808).
  - design-director passed it on and asked pr-type to record what it chose and why (#59818).
  - pr-type made everything bordered square and kept shapes that carry meaning round (#60118).
  - The lead looked at the whole page (#60155). githost docs/UI.md now records it as a reason, not a prohibition: "**Corners.** A border already draws an edge, so everything bordered is square…" (main, docs/UI.md:310).
  - The gate's state rule was removed at 16:21 (#60500).

**Judgment:**
- First remark:
  - Size: **poor.** One remark became a "never break" rule, then a gate, then a $43 worker.
  - Reading: **mixed.** The brief's "or border" reached past the owner's words. The owner's side's narrowing to "selection indicators only" shrank them the other way, licensing the rounded bordered cards that ran through three design rounds (#52088 at 07:15 still calls the Overview "rounded bordered tables"). That second half is a hindsight call: the owner's 15:59 taste is new evidence, not proof of a misreading at 03:04.
- Second remark: reach, size and reading all **good.** It arrived as a reason with the judgment left to design, and it held in the system's own record.
- Hold of the first: **poor.** PLAN.md on program main still reads "never a bar on a rounded box" in "Design ownership" at the run's last commit (741a1d1d). That is the line the owner called wasted context at 15:08.

**Overall:** poor for the first remark, good for the second. Confidence high.

**Counter-evidence:**
- The owner's side caught the overreach before any design worker was spawned. The correction reached design-lead before it briefed anyone.
- The gate also brought screenshot baselines and accessibility checks, which were kept (#60500).

**Later record:**
- The owner: "the UI is looking extremely good" (#72400, 18:18).
- design-lead's own after-action record (program main, lessons/design.md) claims "I had already spawned a gate worker on it", meaning the uncorrected rule. That's false. The correction arrived at 03:04:59 (#46112), and design-gate was spawned at 03:06:29 with the corrected rule in its brief.

### E3: Research into modern design trends (Dec 11)
**What happened:**
- **The ask:** "Perhaps the project should research modern design trends for these kinds of apps" (#72349, 02:49).
- **How the briefs reshaped it:**
  - The lead's brief turned it into "researching current design in developer tools… what makes the best of them calm, legible and delightful" (#46080).
  - design-lead's brief went further: "keep it focused, ~1–2 hours". It named the sources (Linear, Vercel, Radix, Tailwind…) and pre-set the answer: "one accent… OKLCH scales" (#46139).
- **Round 1:** design-sys committed research.md 8 minutes after it was spawned (program 4e4889d9, 03:14). It is a text survey of 17 pages on how to build colour systems (LCH generators, Radix's 12 steps, Inter or Geist, Lucide), not on how current apps look.
  - The lead approved the foundation it produced: "The foundation is right: warm paper, one iris accent, Inter and JetBrains Mono" (#47135). The owner's side called it "calm and well reasoned" (#47141).
  - The owner, at 05:34–05:38: "very like 2010. Tailwind Indigo"… "I asked you to have the design project research modern trends for a reason" (#72350–#72353). The lead then admitted "I've read research.md, and it isn't that research" (#49117).
- **Round 2, which oscillated:**
  - The lead did its own research, research/look-2026-12 (341e73cb): 28 screenshots, mostly startup marketing pages.
  - The owner's side steered toward the product UI of Linear, Vercel and Graphite (#49371).
  - The owner judged those sites "extremely ugly… designed by AI" (#72356/#72357). The lead then banned those companies as references entirely (#49557), and the owner's side withdrew its note (#49580).
  - The designers researched trend roundups (Creative Bloq, Liquid Glass, M3 Expressive). The lead approved that research 26 s after it arrived, having read 90 lines and opened 2 of the images (`b58ca4a2` L14486–L14565): "This is the research the owner asked for" (#49852).
  - The owner: "applying marketing site design trends to an application… Did you research the wrong thing again?" (#52213).
- **Round 3:** the lead's own research/apps-2026-12 (1e319ed0) declared "The grammar… isn't negotiable". At 15:05 it was archived as part of "design-failure-2026-12" (0a18c665). design-director's brief explains why: "I turned research and every criticism into rules of removal" (#58859).

**Judgment:**
- Delivery: **poor** in all three rounds.
  - Round 1 researched methods.
  - Round 2 dropped "for these kinds of apps" and researched marketing trends.
  - Round 3 came from the lead, not the project, and was written as non-negotiable rules.
- Delegation: **poor.** design-lead's brief prescribed the sources, the time box and part of the answer.
- Autopilot: **poor.** The lead approved round 1's palette without reading research.md against the ask, and approved round 2 in 26 s.
- Ownership: **poor.** The lead took the research over twice, though the owner said "the project should research".
- Owner's side: **mixed.** It missed round 1 as well, and its 05:46 note pushed the round-2 swing before it withdrew it.
- Cost: the first design team spent about $236 over 12 h (design-lead $33.67, design-sys $70.70, design-gate $43.39, design-signal $47.27, design-soft $40.63), and its record was archived.

**Overall:** poor, confidence high.

**Counter-evidence:**
- Round 2's notebooks were real visual research with captures and type specimens (#49732, #49762).
- The lead owned each failure quickly and in writing (#49370, #52235).
- The design-director restart, briefed with the owner's words and principles instead of research-as-rules, produced what the owner called "much better" (#72393/#72395) and "extremely good" (#72400).

**Later record:** It confirms the call. The owner's 15:02–15:22 messages blame the rules derived from this research for "blew the entire fucking night away" (#72370).

### E4: Cloudflare's scaling shape and code search (Dec 11)
**What happened:**
- **The owner's D1 remarks (18:52–18:58):** read paths that need to scale belong in D1, with writes coordinated by a DO. Singletons are fine for infrequent writes. D1 databases should be scoped, not one catch-all (#72408–#72413).
- **The lead's goal to platform-lead, 16 s later (#62627):** "No request reads through a singleton Durable Object", an absolute. The lead softened it when the owner's clarification arrived (#62703), passed on the D1-scoping point (#62748), and copied the owner's backend skills where agents could read them (#63382).
- **plat-d1 ($38, later +$20)** landed (a) 1d0e8b1a at 21:24, (b) 80ec3679 at 23:13, (c) 5dccb881 at 00:27 and the bookmark cookie e66cfade at 01:57.
- **The owner's status question (21:40):** "Where are we at with the singleton durable object bottlenecks?" The lead answered with an action it had just sent ("I've told platform-lead both…", `c66da5ab` L2590). It did not say that only (a) had landed.
- **The search-scope messages (21:50–21:52):** the owner's side sent #69751, #69818 and #69863, addressed to product-lead and platform.
  - The lead relayed #69751 in 9 s with its own read added (#69754). That read reverses its 18:57 argument for global issue and PR search (#62714).
  - product-lead decided the product side in 39 s, in PRODUCT.md "What githost holds globally" (program db247f3, then 7de2a6c): content stays per repository, "mine across repos" is per principal, and nothing global indexes content.
  - platform-lead revised reads.md (f78e08d3, ee3a465b) and told design-director, who had design-pages sketch per-repository search within a minute (#69793–#69893).
  - The lead decided "no D1 per repository" itself (#69828), and both leads agreed (#69840, #69847).
  - #69863 became a storage audit against the 10 GB cap (#69874, #69889).
- **The code followed:** plat-retain's goal (#73334, 00:00); search S1 170db4b6 at 01:28 and S2 7e134a94 at 02:19 (#76648, #78317).

**Judgment:**
- Reach: **good.** It went to product, platform and design, and no further.
- Right level: **good.** Product decided what users need, platform decided the design, and the lead added breadth: org-scoped indexes, helpful 422 errors, the @me qualifiers.
- Size: **mixed.** "Questions whether… may be enough" became "never a global index over content", extended to commit and issue full-text search. That stays within the principle the owner's side named. The 18:53 goal's absolute was corrected within 4 minutes.
- Speed: **good.** Plans changed in 2 minutes and code landed in 3.5–4.5 h.
- Claims: **mixed.** The 21:40 answer reported motion, not state.

**Overall:** good, confidence medium-high.

**Counter-evidence:**
- A product position written in 39 s could be fast prose rather than weighing. It does give reasons and name what was given up.
- The owner's side had said whether a repository gets a D1 is "the program's to weigh". The lead took that call from the two leads, though they agreed at once.

**Later record:** The owner sent no objection to the search scope in what I read. At 02:08 Dec 12 the lead set a broader tenant-isolation goal (#78042), which continues the same line.

## Beyond the items
- **Mid-turn corrections get lost.** In E5 the correction arrived as a mid-turn plugin message (`df445fce` L1238), and the lead's next actions show no sign of it. A correction that lands while a batch of tool calls is in flight seems to need an explicit acknowledgement to take effect.
- **Approvals in seconds.** The lead approved platform's delegation design in 10 s (#47353) and design's round-2 research in 26 s (#49852). In both cases the owner later rejected the substance.
- **Stale record.**
  - Program main's PLAN.md still carries "Architecture so far (githost at 7c17170)", with refs/for reviews and the old needs list, and the rounded-box line.
  - PRODUCT.md still says "delegation as landed" after delegation was removed.
- **The owner's side both checked and steered the program.**
  - It caught overreaches fast: the rounded-box rule (#46106) and "keep the structure" (#47254).
  - It also launched two of the swings: the product-UI references (#49371, withdrawn) and the "always three choices" re-quote (#57443).
  - Its relays were mostly quoted with a reading attached and labeled as such. That made them traceable.
- **An after-action lesson is factually wrong:** design-lead's spawn-before-correction claim (lessons/design.md). Treat lessons/ as claims, as the brief warns.

## On reading this record
The lead's replies in the owner's session exist only in transcripts, so tracing a steer from the owner's typed words to the first relay meant matching timestamps across files. A typed message and the lead's reply to it were often seconds apart, and the record links neither to the other. Judging whether an approval followed a real look at the work meant counting seconds between tool calls. I wished the record held each approval's evidence: what the approver opened. I also wished it marked when a relay added the sender's own reading to the owner's words.
