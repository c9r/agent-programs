import {
  apply,
  emptyState,
  type ProgramReader,
  type ProgramEvent,
  type RepoView,
  type TranscriptEntry,
} from "@ap/shared";

/**
 * A running daemon's program, read through its owner API, for `astro dev`: the
 * daemon renders the built UI in its own process, but a dev server is another
 * process, so it folds the daemon's event stream into a state of its own.
 */
export function remoteSource(
  base: string,
  token: string,
): { source: ProgramReader; ready: Promise<void> } {
  const state = emptyState();
  const log: ProgramEvent[] = [];
  const listeners = new Set<(e: ProgramEvent) => void>();
  const headers = { authorization: `Bearer ${token}` };
  const get = (path: string) => fetch(`${base}${path}`, { headers });
  const take = (e: ProgramEvent) => {
    if (e.seq <= state.seq) return;
    apply(state, e);
    log.push(e);
    for (const l of listeners) l(e);
  };

  async function follow(): Promise<void> {
    for (;;) {
      try {
        const r = await get(`/api/events/stream?after=${state.seq}`);
        const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (
          let next = await reader.read();
          !next.done;
          next = await reader.read()
        ) {
          buffer += next.value;
          for (
            let end = buffer.indexOf("\n\n");
            end >= 0;
            end = buffer.indexOf("\n\n")
          ) {
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const data = block
              .split("\n")
              .filter((l) => l.startsWith("data:"))
              .map((l) => l.slice(5).trimStart())
              .join("\n");
            // The daemon's own events, typed by @ap/shared on both ends: the
            // dev server trusts its daemon as the built UI trusts its host.
            if (data && !/^event: ping$/m.test(block))
              take(JSON.parse(data) as ProgramEvent);
          }
        }
      } catch {
        // The daemon went away; try again shortly.
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  const ready = get("/api/events")
    .then((r) => r.json())
    .then((events: ProgramEvent[]) => {
      for (const e of events) take(e);
      void follow();
    });
  const json = async <T>(path: string): Promise<T | null> => {
    const r = await get(path);
    // JSON the daemon's API answers with, of the type its route returns.
    return r.ok ? ((await r.json()) as T) : null;
  };

  const source: ProgramReader = {
    state,
    events: (after = 0) => log.filter((e) => e.seq > after),
    subscribe: (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    transcript: async (name) => {
      const entries = await json<TranscriptEntry[]>(
        `/api/transcript/${encodeURIComponent(name)}`,
      );
      return entries !== null && entries.length > 0 ? entries : null;
    },
    repos: async () => (await json<string[]>("/api/repos")) ?? [],
    repo: (name) => json<RepoView>(`/api/repos/${encodeURIComponent(name)}`),
    file: async (repo, path) => {
      const r = await get(
        `/api/repos/${encodeURIComponent(repo)}/file?path=${encodeURIComponent(path)}`,
      );
      return r.ok ? r.text() : null;
    },
    act: {
      approve: (project, budget) =>
        send("POST", `/api/projects/${encodeURIComponent(project)}/approve`, {
          budget,
        }),
      startLead: (lead) => send("POST", "/api/lead", lead),
      say: (text) => send("POST", "/api/lead/say", { text }),
      steer: (condition) => send("POST", "/api/lead/goal", { condition }),
      changeSettings: (patch) => send("PATCH", "/api/settings", patch),
      stopAll: () => send("POST", "/api/stop", {}),
    },
  };
  async function send(
    method: string,
    path: string,
    body: unknown,
  ): Promise<void> {
    const r = await fetch(`${base}${path}`, {
      method,
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const failure: unknown = await r.json().catch(() => ({}));
      throw new Error(
        typeof failure === "object" &&
          failure !== null &&
          "error" in failure &&
          typeof failure.error === "string"
          ? failure.error
          : r.statusText,
      );
    }
  }
  return { source, ready };
}
