import type { ComponentChildren } from "preact";
import { nonEmpty } from "./filled.ts";

/*
 * Agents write plain text with a little Markdown in it: paragraphs, "- " and
 * "1. " lists, backticked code, the odd **bold**, and SHAs. RichText keeps that
 * structure, so a long report reads as the list it is, and sets code and SHAs
 * in mono. It never interprets anything else: no links, no HTML.
 */

const INLINE =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b)/g;

const FULL_SHA = /^[0-9a-f]{12,40}$/;

/**
 * A SHA as git shows it, seven characters, with the whole of it as the tooltip.
 */
function sha(text: string) {
  return FULL_SHA.test(text) ? (
    <code title={text}>{text.slice(0, 7)}</code>
  ) : (
    <code>{text}</code>
  );
}

function inline(text: string): ComponentChildren {
  const parts = text.split(INLINE);
  return parts.map((p, i) => {
    if (i % 2 === 0) return p;
    if (p.startsWith("`")) return sha(p.slice(1, -1));
    if (p.startsWith("**")) return <strong>{p.slice(2, -2)}</strong>;
    return sha(p);
  });
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul" | "ol"; items: string[] };

function blocks(text: string): Block[] {
  const out: Block[] = [];
  // The block lines join: the last one, until a blank line closes it.
  let cur: Block | null = out.at(-1) ?? null;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      cur = null;
      continue;
    }
    const kind = BULLET.test(line) ? "ul" : NUMBER.test(line) ? "ol" : "p";
    if (kind === "p") {
      // An indented line under a list item continues it.
      if (cur && cur.kind !== "p" && /^\s+/.test(raw)) {
        cur.items[cur.items.length - 1] += ` ${line.trim()}`;
        continue;
      }
      if (cur?.kind !== "p") {
        cur = { kind: "p", lines: [] };
        out.push(cur);
      }
      cur.lines.push(line);
    } else {
      if (cur?.kind !== kind) {
        cur = { kind, items: [] };
        out.push(cur);
      }
      cur.items.push(line.replace(kind === "ul" ? BULLET : NUMBER, ""));
    }
  }
  return out;
}

/** An agent's text with its paragraphs, lists and code kept. */
export function RichText({
  text,
  class: cls,
}: {
  text: string;
  class?: string;
}) {
  return (
    <div class={nonEmpty(cls) ? `rich ${cls}` : "rich"}>
      {blocks(text).map((b) =>
        b.kind === "p" ? (
          <p>
            {b.lines.map((l, i) => (
              <>
                {i > 0 && <br />}
                {inline(l)}
              </>
            ))}
          </p>
        ) : b.kind === "ul" ? (
          <ul>
            {b.items.map((t) => (
              <li>{inline(t)}</li>
            ))}
          </ul>
        ) : (
          <ol>
            {b.items.map((t) => (
              <li>{inline(t)}</li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}

/**
 * One line of an agent's text, such as a commit subject or a goal, with its
 * code set in mono.
 */
export function InlineText({ text }: { text: string }) {
  return <span class="rich rich--plain">{inline(text)}</span>;
}
