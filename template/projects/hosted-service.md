# A hosted service with billing

## What it's for

Running the deliverable for other people as a service: plans and limits, billing, keeping strangers on one instance safely apart, and the public page people arrive at. People judge a service by the moments it says no and the moments it takes their money. Those moments decide whether they stay as much as the product underneath.

## What it delivers, and where

In the deliverable: the plans mechanism, metering and enforcement, the billing integration, hardening against abuse and between accounts, and the front page. Where others also run the product themselves, all of it sits behind configuration and is off by default. The program repository holds the cost study, the limits decision with its reasons, the threat review with each finding's status, and a notebook per area.

## How it's staffed

A project lead and one worker per concern: plans and metering (beginning with the cost study), billing, hardening, and the front page, which goes through whoever owns the product's design. The lead decides the numbers the cost study informs. Pricing and what customers are charged for are product decisions, and they belong with whoever owns the product. Real payment keys, the domain and launch are typically reserved to the owner, and the program makes each of them a configuration step.

## What tends to work

- **Study the cost before choosing limits.** Price each unit of work from the vendor's current price pages and from the code's own counts of what each operation does, then model a light, a typical and a heavy account for a month. The study usually shows that one or two things are nearly all the cost and the rest is rounding. Limits belong on those.
- **Charge in units customers understand.** Customers can predict storage and build minutes. Internal resource time, passed straight through, they can't predict. Plans don't have to mirror costs one for one; tiers absorb the variance. Watch the rare outlier as an operator figure, and talk to that account instead of throttling it.
- **Treat the limit as part of the experience.** Warn before the wall, at a few thresholds, in every place the user works. Refuse only past a grace margin. Let running work finish, keep reads working, and delete nothing. Every refusal says what's over, by how much, and what to do next, in the same words in every channel.
- **Enforce where the cost is incurred,** at the write that causes it, with a fixed amount of work per check. Keep checks off read paths.
- **Treat a billing event as a pointer.** Verify its signature, then re-read the subscription's current state from the provider rather than trusting the event's order or contents. Apply events idempotently, one at a time per account. Record the customer before checkout begins, so every later event can be checked against it.
- **Prove billing against the provider's test mode and official mock.** The mock checks every call against the provider's specification and catches wrong endpoints before a real key ever exists.
- **Review the threat as strangers sharing one instance.** Ask what someone with a free account can do to another account or to the operator's bill. Split the system into areas, read each as an attacker, verify severe findings in the code, and track each to fixed. Hardening applies to every instance, because any instance can have strangers on it.
- **Keep one product.** A "managed mode" forks behavior, tests and documentation. A configuration block that turns on plans and billing, with everything else identical, keeps the service and the self-hosted product the same thing.

## How done is judged

As a customer and an operator would judge it: a stranger signs up, uses it, meets a limit and understands it, pays, and can't reach anyone else's data. The operator can see what each account costs. Everyone running it without plans configured sees no difference at all.

## How it tends to go wrong

- **The cost structure passed through as the price.** Charging for whatever internal resource is expensive makes the bill unpredictable, and customers leave over surprises more than over price.
- **A hard wall at the limit.** Work refused without warning, in words that don't say why or what to do, is the moment a customer decides to go.
- **Product calls made inside the project.** Units, tiers and whether the hosted service is a separate product shape the whole product. Made in a corner, they get reversed by whoever owns the product, after the work is built.
- **Trust in internal boundaries.** A master secret reachable from a user's job, a sandbox that quietly runs without isolation when it can't start, an internal route reachable from outside: each is invisible to the people building features, and fatal once strangers share the instance.
- **Event order trusted.** Ordering billing events by timestamp fails on ties and retries. Re-reading the current state doesn't.
