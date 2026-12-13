import { existsSync, readFileSync } from "node:fs";
import { agentByName } from "@ap/shared";
import type { Store } from "./store.ts";

/**
 * Turns the lines the repositories' post-receive hooks write into
 * `repo.updated` events. Each line becomes one event, so the number of such
 * events in the log says how many lines have been read, across restarts.
 */
export function watchPushes(
  store: Store,
  file: string,
  everyMs = 500,
): () => void {
  let consumed = store.events().filter((e) => e.type === "repo.updated").length;
  const read = () => {
    if (!existsSync(file)) return;
    const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
    for (const line of lines.slice(consumed)) {
      consumed++;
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
