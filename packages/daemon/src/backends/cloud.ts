import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Agent } from "@ap/shared";
import type { Reporter, SessionBackend, SessionSpec } from "../backend.ts";
import { stringField } from "../json.ts";
import type { Workspace } from "../workspace.ts";
import { ensureTrusted, scrubbed } from "./lead.ts";

const run = promisify(execFile);

/**
 * Agents in Claude Code cloud sessions. `claude --cloud` starts one from the
 * agent's clone of the program repository, which it uploads, and needs a
 * terminal, so it runs under expect (E5, E8). The session then lives in its
 * container: the repository's SessionStart hook loads the program-mod (E14) and
 * points git at the daemon, and `.mcp.json` points the `program` server at it,
 * both through the relay. The agent is identified by its session's id, so the
 * container holds no credential at all (E21).
 *
 * Nothing on this machine can end a cloud session. Stopping one is the
 * platform's: its session id stops opening anything but the inbox, and the
 * inbox tells its mod to answer in the model's place.
 */
export class CloudBackend implements SessionBackend {
  private readonly ws: Workspace;
  private readonly reporter: Reporter;
  private readonly claude: string;

  constructor(ws: Workspace, reporter: Reporter, claudePath: string) {
    this.ws = ws;
    this.reporter = reporter;
    this.claude = claudePath;
  }

  async start(spec: SessionSpec): Promise<void> {
    // A cloud session outlives the daemon; on resume it is still there, and
    // reconnects through the relay.
    if (spec.resume) return;
    const { agent } = spec;
    const dirs = this.ws.prepare(agent, spec.token);
    const env = scrubbed();
    ensureTrusted(this.claude, dirs.cwd, env);
    // --model goes before --cloud, or it is read as part of the description
    // (E8).
    const script = `
      set timeout 150
      cd {${dirs.cwd}}
      spawn {${this.claude}} --model {${agent.model}} --cloud $env(AP_BRIEF)
      expect {
        -re {claude\\.ai/code/(session_[A-Za-z0-9]+)} { puts "\\nAP_SESSION=$expect_out(1,string)" }
        -re {[Ee]rror[^\\r\\n]*} { puts "\\nAP_ERROR=$expect_out(0,string)"; exit 1 }
        timeout { puts "\\nAP_ERROR=timed out"; exit 1 }
        eof { exit 1 }
      }
      expect -timeout 10 eof
    `;
    const out = await run("expect", ["-c", script], {
      env: { ...env, AP_BRIEF: agent.brief },
      maxBuffer: 4 << 20,
    }).then(
      (r) => r.stdout,
      (err: unknown) =>
        stringField(err, "stdout") ?? stringField(err, "message") ?? "",
    );
    const sessionId = out.match(/AP_SESSION=(session_[A-Za-z0-9]+)/)?.[1];
    if (sessionId === undefined) {
      const why = out
        .match(/AP_ERROR=(.*)/)?.[1]
        ?.replace(/\x1b\[[0-9;?<>=]*[a-zA-Z]/g, "")
        .trim();
      throw new Error(
        `claude --cloud did not create a session${why !== undefined && why !== "" ? `: ${why}` : ""}`,
      );
    }
    this.reporter.session(
      agent.id,
      sessionId,
      `https://claude.ai/code/${sessionId}`,
    );
  }

  async stop(_agent: Agent): Promise<void> {
    // The daemon's own record of the stop is what ends it: see the class
    // comment.
  }
}
