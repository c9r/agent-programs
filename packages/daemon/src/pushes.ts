import { closeSync, existsSync, openSync, readSync } from "node:fs";
import { agentByName } from "@ap/shared";
import type { Store } from "./store.ts";

/**
 * Turns the lines the repositories' post-receive hooks write into
 * `repo.updated` events. Each line becomes one event, so the number of such
 * events in the log says how many lines have been read, across restarts.
 * The file only grows, and it grows for as long as the program runs, so each
 * read takes up where the last one ended.
 */
export function watchPushes(
  store: Store,
  file: string,
  everyMs = 500,
): () => void {
  // The lines already in the log, which the first read goes past.
  let skip = store.events().filter((e) => e.type === "repo.updated").length;
  let at = 0;
  // Bytes of a line whose end hasn't been written yet.
  let partial = Buffer.alloc(0);
  const chunk = Buffer.alloc(1 << 20);
  const added = (): string[] => {
    const fd = openSync(file, "r");
    const parts = [partial];
    try {
      for (let n; (n = readSync(fd, chunk, 0, chunk.length, at)) > 0; at += n)
        parts.push(Buffer.from(chunk.subarray(0, n)));
    } finally {
      closeSync(fd);
    }
    const bytes = Buffer.concat(parts);
    const end = bytes.lastIndexOf(0x0a) + 1;
    partial = bytes.subarray(end);
    return bytes.toString("utf8", 0, end).split("\n").filter(Boolean);
  };
  const read = () => {
    if (!existsSync(file)) return;
    for (const line of added()) {
      if (skip > 0) {
        skip--;
        continue;
      }
      // The hook names the agent the daemon authenticated for the push, or the
      // platform for its own.
      const [
        repo = "",
        ref = "",
        before = "",
        after = "",
        pusher = "",
        subject = "",
      ] = line.split("\t");
      const agent = agentByName(store.state, pusher);
      store.append(agent?.id ?? "daemon", {
        type: "repo.updated",
        data: {
          repo,
          ref,
          before,
          after,
          pusher: agent ? agent.name : null,
          subject: subject || null,
        },
      });
    }
  };
  read();
  const timer = setInterval(read, everyMs);
  return () => clearInterval(timer);
}
