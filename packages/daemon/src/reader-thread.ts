// The thread `Reader` (reader.ts) runs: it answers each read of the record as
// it finishes, from its own connection to the log, which only reads.
import { DatabaseSync } from "node:sqlite";
import { parentPort, workerData } from "node:worker_threads";
import { Refusal } from "@ap/mcp";
import type { Answer, Question } from "./reader.ts";
import { readLog, readTranscript } from "./reading.ts";

const port = parentPort;
if (port === null) throw new Error("reader-thread.ts runs as a worker thread");
let db: DatabaseSync | undefined;

async function read(q: Question["read"]): Promise<string> {
  if (q.kind === "transcript") return await readTranscript(q.dir, q.query);
  db ??= new DatabaseSync(String(workerData), { readOnly: true });
  return readLog(db, q.agents, q.query);
}

port.on("message", (q: Question) => {
  read(q.read).then(
    (text) => port.postMessage({ id: q.id, text } satisfies Answer),
    (err: unknown) =>
      port.postMessage({
        id: q.id,
        error: err instanceof Error ? err.message : String(err),
        refused: err instanceof Refusal,
      } satisfies Answer),
  );
});
