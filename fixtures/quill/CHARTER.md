# Charter: quill

## Purpose

The same Markdown renders differently in every tool, because most parsers approximate the spec instead of implementing it, and the hard cases are where they part: emphasis, nested lists, link reference definitions, raw HTML. quill renders Markdown to HTML exactly as CommonMark specifies, so that whoever depends on it gets the spec's answer every time, and fast on any input, including input written to make a parser slow.

- **The library and CLI** live in `quill`, cloned beside this repository. They run on Node 24 or later and have no runtime dependencies, because a parser ends up in other people's dependency trees. They implement CommonMark 0.31.2, the current version, and nothing beyond it: extensions such as tables or strikethrough are out of scope until the core is complete, and then they are the program's call.
- **Success:** every example in the CommonMark 0.31.2 specification renders to the HTML the spec gives, shown by a test anyone can run with Node alone; and rendering time grows linearly with the size of the input on the pathological inputs the reference implementations test against (deep nesting, long runs of unmatched delimiters and brackets, many link reference definitions), shown by a benchmark anyone can run.

This repository is the program repository: the program's memory, which every agent reads and writes. It holds whatever the program uses to organize and carry out its work, and never the library.

## Reserved calls

These need breadth no agent has, so the owner decides them: by asking for one, by handing it to the lead, or when one is brought with a recommendation. Everything else is the program's.

- Publishing anything outside this machine: a package on npm, a public repository.
- Anything billed to an API key or to usage credits.
- Spending beyond the program's budget.
- Changing the spirit of this charter: what quill is for and what it asks. The lead changes its wording and details as the work teaches, and records why.

## Guidance

- **The machine is shared** with another, much larger program, and its disk is nearly full. Tooling that installs little suits it, and what a build leaves behind should be cleaned up when it's no longer needed.
- **Read the specification itself,** at spec.commonmark.org, rather than trusting memory: the spec's precise rules, not the common idea of Markdown, decide every hard case.
