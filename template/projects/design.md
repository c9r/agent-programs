# Design

## What it's for

How the product looks and feels: its visual identity, the system that carries it (color, type, space, components), and every screen composed in it. People judge a product by this before anything else. It's also the work where a program most needs one eye trusted to decide, because design made by consensus or by rule comes out as nobody's design.

## What it delivers, and where

The design lives in the product. In software that means tokens, components, pages, a living library showing every component in every state, and a short document describing the system and its reasoning, all landed on the deliverable's `main`. The program repository holds whole-screen frames of each proposal beside what's on `main` now, the director's judgments round by round, and the plan.

## How it's staffed

A design director who judges by eye and decides, outside the projects that build features, so that how the whole looks is somebody's job. For the first screen, two or three designers each compose the whole screen from a different starting bet: one led by typography, one by surfaces and color, one by the designer's own idea of the product done with care. The director judges their frames, sends them back, then picks one designer to carry the direction, folding in the best ideas from the others. The carrier rolls the design out screen by screen. A worker who lands each batch helps, and so does one who turns what the screens share into a component library once there are enough of them to see the patterns. Starting bets are where designers begin, not rules they must follow.

## What tends to work

- **One screen first.** Choose the screen users spend most time on, get it right whole, in each theme and at real sizes, and let it set the bar for every screen after.
- **Explore wide, then commit.** Several whole-screen bets judged side by side find more than one designer iterating alone. A designer's first proposal tends to be safe, so plan a push-back round into the budget.
- **Judge the whole screen, at actual size, beside what it replaces, before reading the designer's notes.** Crops show craft. Only the whole screen shows whether there's a design and where the eye goes first.
- **Try choices on the real screen.** Typefaces, palettes and densities look different in the product than on a specimen sheet. Setting a dozen candidates in the real screen and choosing by eye is quicker than arguing about them. How weight and emphasis are used by role often matters more than which face is chosen.
- **Give the owner's observations with their reasons, not as rules.** "This screen tires the eye and gives it no first place to look" lets a designer find the remedy. "Headings no larger than a fixed size" decides it for them, and decides it wrongly for every case the author didn't foresee.
- **Let the gate hold decisions and catch defects, never taste.** A check belongs in the gate if it holds committed work still (pixel baselines) or measures something a user would call broken whatever the design (contrast, overflow on a phone, text off its baseline). A check that prescribes a look overrides the designer on every screen.
- **Refactor without moving pixels.** A component-library refactor that keeps every screenshot baseline unchanged can ride alongside the rollout without reopening decided screens.
- **Keep public screenshots current** with every visual landing, since they're what many people see first.

## How done is judged

As the product's users would judge it: the whole screen, at a glance, at actual size, in each theme and width, against the owner's request in their own words and against the best current work of its kind. Comparing only with the previous version shows whether it's better than that, not whether it's good. Someone has to look and answer "is this beautiful, readable and current?", and that someone is the director before it's the owner.

## How it tends to go wrong

- **Research answers a different question.** A request for current design comes back as a method for building a color system, nobody checks it against the request, and the design lands on the defaults of a few years ago. Check research, and the work built on it, against the request at its source. Name every default as a default, and keep it only with an argument for why it's right here.
- **The wrong comparison.** Judged against the product's own earlier look, any change reads as progress, and "less like before" stands in for "modern".
- **Criticism turned into rules.** Each criticism becomes a written rule, every screen obeys them, critique checks compliance on small crops, and removal reads as progress. The result has no design in it. Judgment by eye on the whole screen is the remedy. Another rule isn't.
- **Process in place of judgment.** Studio rituals such as quotas of studies, pin-ups and crit rules produce a lot of work and feel rigorous. They don't replace one person with taste looking at the whole and deciding.
- **A paraphrase becomes law.** An observation about one element, restated on its way down the hierarchy, becomes a ban on a whole class of elements. Carry the observation with its reason, at the size it was made, and test any rule against a few things it must still allow.
- **A visual gate in everyone's path.** Screenshots on every landing in every project multiply into load, time and side effects such as a display kept awake. Run visual checks only on changes that can affect the look, and count what they cost.
