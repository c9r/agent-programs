/** A role's name, which is also its file's: `roles/<name>.md` in the program repository. */
export const ROLE_NAME = /^[a-z][a-z0-9-]{0,39}$/;

/**
 * A role file's front matter, its plain `key: value` lines, and the text
 * after it. The front matter describes the role to whoever chooses one, such
 * as a lead starting an agent; only the text after it reaches the session.
 */
export function frontMatter(text: string): {
  fields: Record<string, string>;
  body: string;
} {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { fields: {}, body: text };
  const fields: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (kv)
      fields[kv[1]!.toLowerCase()] = kv[2]!
        .trim()
        .replace(/^(["'])(.*)\1$/, "$2");
  }
  return { fields, body: text.slice(m[0].length).replace(/^\s*\n/, "") };
}
