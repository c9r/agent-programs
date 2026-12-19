import { Worker } from "node:worker_threads";
import { Refusal, type LogQuery, type TranscriptQuery } from "@ap/mcp";

/** One read of the record, as the thread is asked it. */
export interface Question {
  id: number;
  read:
    | {
        kind: "log";
        agents: Array<{ id: string; name: string }>;
        query: LogQuery;
      }
    | { kind: "transcript"; dir: string; query: TranscriptQuery };
}

export type Answer =
  | { id: number; text: string }
  | { id: number; error: string; refused: boolean };

interface Waiting {
  resolve(text: string): void;
  reject(err: Error): void;
}

/**
 * Reads the record for agents (reading.ts) on a thread of its own. A search
 * goes through the whole log, or a session's whole transcript, which is
 * hundreds of megabytes; the daemon answers every agent's messages, pushes and
 * fetches from one thread, so a search there holds all of them up.
 */
export class Reader {
  private readonly log: string;
  private thread: Worker | null = null;
  private readonly waiting = new Map<number, Waiting>();
  private asked = 0;

  /** `log` is the event log's file. */
  constructor(log: string) {
    this.log = log;
  }

  read(read: Question["read"]): Promise<string> {
    const thread = (this.thread ??= this.start());
    const id = ++this.asked;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      thread.postMessage({ id, read } satisfies Question);
    });
  }

  private start(): Worker {
    const thread = new Worker(new URL("./reader-thread.ts", import.meta.url), {
      workerData: this.log,
    });
    thread.unref();
    thread.on("message", (a: Answer) => {
      const w = this.waiting.get(a.id);
      this.waiting.delete(a.id);
      if ("text" in a) w?.resolve(a.text);
      else w?.reject(a.refused ? new Refusal(a.error) : new Error(a.error));
    });
    // A thread that ends takes its reads with it, and the next read starts another.
    let why = new Error("The thread that reads the record ended.");
    thread.on("error", (err) => {
      why = err instanceof Error ? err : new Error(String(err));
    });
    thread.on("exit", () => {
      if (this.thread !== thread) return;
      this.thread = null;
      for (const w of this.waiting.values()) w.reject(why);
      this.waiting.clear();
    });
    return thread;
  }

  async close(): Promise<void> {
    await this.thread?.terminate();
  }
}
