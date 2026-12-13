import type { EventOf, ProgramEvent } from "./events.ts";

export type RepoUpdate = EventOf<"repo.updated">;

/** The branch a ref names: `refs/heads/project/core` is `project/core`. */
export function branchOf(ref: string): string {
  return ref.replace(/^refs\/heads\//, "");
}

/** Whether a SHA is quoted in a text, by its first seven characters or more. */
export function mentions(text: string, sha: string): boolean {
  return text.includes(sha.slice(0, 7));
}

/**
 * Who was notified because of a repository update: the recipients of messages
 * from whoever pushed it that quote its SHA. Notifications point to changes by
 * SHA, so this is how the log ties a merge to the agents its author judged it
 * concerned. Order isn't used: hooks report pushes a moment after they happen,
 * so a notification can be logged before the push it quotes.
 */
export function notifiedOf(
  events: readonly ProgramEvent[],
  update: RepoUpdate,
): string[] {
  const to = new Set<string>();
  for (const e of events) {
    if (
      e.type === "message.sent" &&
      e.actor === update.actor &&
      mentions(e.data.text, update.data.after)
    )
      for (const r of e.data.to) to.add(r);
  }
  return [...to].sort();
}

/** Every update to a branch, in order. */
export function updatesTo(
  events: readonly ProgramEvent[],
  repo: string,
  branch: string,
): RepoUpdate[] {
  return events.filter(
    (e): e is RepoUpdate =>
      e.type === "repo.updated" &&
      e.data.repo === repo &&
      branchOf(e.data.ref) === branch,
  );
}
