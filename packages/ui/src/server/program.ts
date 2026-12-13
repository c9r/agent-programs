import {
  emptyState,
  type Agent,
  type OwnerAccess,
  type OwnerActs,
  type RepoView,
} from "@ap/shared";
import type { View } from "../lib/program.ts";
import type { TranscriptState } from "../lib/doing.ts";
import { filled } from "../design/filled.ts";

/**
 * Everything the owner's pages read and do, in one place. Pages, endpoints and
 * actions reach the program only through `programOf`, never through what the
 * host hands the server, so the host can change without the pages changing.
 *
 * The host today is the daemon: it renders the pages in its own process and
 * puts the program it holds (a `ProgramReader`) and who is asking in
 * `Astro.locals`. On a Worker the same module would read the program from
 * its Durable Object and the owner from a cookie, and the pages would not
 * know the difference.
 */
export interface OwnerProgram {
  /** Who is asking: the owner, a browser with no token, or one refused. */
  access: OwnerAccess;
  /** The program as a page renders it: empty for anyone but the owner. */
  view(): View;
  repos(): Promise<string[]>;
  repo(name: string): Promise<RepoView | null>;
  /** A file on a repository's main, such as the lead's STATUS.md. */
  file(repo: string, path: string): Promise<string | null>;
  /** These agents' transcripts, as far as this machine has them. */
  transcripts(agents: Agent[]): Promise<Map<string, TranscriptState>>;
  /** The stream that tells an open page the program changed. */
  live(request: Request): Response;
  /** What the owner does; each rejects with the platform's reason. */
  act: OwnerActs;
}

const refused = (): Promise<never> =>
  Promise.reject(new Error("Only the owner can do that."));

export function programOf(locals: App.Locals): OwnerProgram {
  const source = locals.program;
  const owner = locals.access === "owner";
  const read = <T>(f: () => Promise<T>, none: T): Promise<T> =>
    owner ? f() : Promise.resolve(none);
  return {
    access: locals.access,
    view: () =>
      owner
        ? {
            state: source.state,
            events: source.events(),
            access: locals.access,
            now: Date.now(),
          }
        : {
            state: emptyState(),
            events: [],
            access: locals.access,
            now: Date.now(),
          },
    repos: () => read(() => source.repos(), []),
    repo: (name) => read(() => source.repo(name), null),
    file: (repo, path) => read(() => source.file(repo, path), null),
    transcripts: (agents) =>
      read(async () => {
        const out = new Map<string, TranscriptState>();
        await Promise.all(
          agents.map(async (a) => {
            const local =
              a.backend !== "cloud" && a.backend !== "scripted" && a.sessionId;
            const entries = filled(local)
              ? await source.transcript(a.name)
              : null;
            out.set(
              a.name,
              entries ? { status: "read", entries } : { status: "absent" },
            );
          }),
        );
        return out;
      }, new Map()),
    live: (request) =>
      owner
        ? changes(source, request)
        : new Response("owner token required", { status: 401 }),
    act: owner
      ? source.act
      : {
          approve: refused,
          startLead: refused,
          say: refused,
          steer: refused,
          changeSettings: refused,
          stopAll: refused,
        },
  };
}

/**
 * When the program changes: a server-sent stream of the log's newest
 * sequence number, at most about once a second. It carries nothing of the
 * program but that number; the page is what the server renders.
 */
function changes(source: App.Locals["program"], request: Request): Response {
  const encoder = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      let pending: ReturnType<typeof setTimeout> | null = null;
      const off = source.subscribe(() => {
        pending ??= setTimeout(() => {
          pending = null;
          send(`data: ${source.state.seq}\n\n`);
        }, 1000);
      });
      const ping = setInterval(() => send(": ping\n\n"), 15_000);
      stop = () => {
        off();
        clearInterval(ping);
        if (pending) clearTimeout(pending);
        stop = () => {};
      };
      request.signal.addEventListener("abort", () => {
        stop();
        try {
          controller.close();
        } catch {
          /* closed */
        }
      });
      // Where the program is now, so a page rendered before a gap catches up.
      send(`retry: 2000\ndata: ${source.state.seq}\n\n`);
    },
    cancel() {
      stop();
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
    },
  });
}
