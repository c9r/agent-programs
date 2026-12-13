// How an open page hears that the program changed: the one place that knows
// the transport. Today it is a server-sent stream from `/live`; a host that
// pushes changes another way (a Durable Object's WebSocket) replaces this
// file, and the live refresh above it stays as it is.

export interface Changes {
  /** The program's log reached this sequence number. */
  changed(seq: number): void;
  /** The stream is up again after a drop. */
  up(): void;
  /** The stream dropped; it tries again by itself. */
  down(): void;
  /** The server refused the stream for good: this browser isn't the owner's any more. */
  refused(): void;
}

/** Follows the program's changes until `stop` is called. */
export function followChanges(on: Changes): { stop(): void } {
  let source: EventSource | null = null;
  let stopped = false;
  const open = () => {
    if (stopped) return;
    const s = new EventSource("/live");
    source = s;
    s.addEventListener("open", () => on.up());
    s.addEventListener("message", (e) => on.changed(Number(e.data)));
    s.addEventListener("error", () => {
      on.down();
      // An EventSource gives up only on a refusal; reconnect after it once
      // the page has looked at itself again.
      if (s.readyState === EventSource.CLOSED) {
        source = null;
        on.refused();
        setTimeout(open, 2000);
      }
    });
  };
  open();
  return {
    stop: () => {
      stopped = true;
      source?.close();
    },
  };
}
