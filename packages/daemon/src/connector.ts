// The owner's connector: a third face of the daemon, beside the agents' port
// and the owner UI's. Any of the owner's Claude chats on claude.ai reaches it
// as a custom connector, at https://<relay>/<channel>/owner/mcp, with a token
// of its own in its Authorization header (notebooks/owner-connector.md).
import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Hono } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  ownerServer,
  type OwnerPlatform,
  type OwnerServerOptions,
} from "@ap/mcp";
import {
  leadMessages,
  programLead,
  repliesTo,
  type AgentId,
  type ProgramEvent,
} from "@ap/shared";
import type { Daemon } from "./daemon.ts";
import { ownerChannel } from "./store.ts";

/** Where the relay hands the daemon a connector's requests: `/<channel>/owner/mcp` on the relay. */
export const CONNECTOR_PATH = "/owner/mcp";

/** Whether a request through the relay is for the owner's connector rather than an agent. */
export function forConnector(path: string): boolean {
  return path === "/owner" || path.startsWith("/owner/");
}

/**
 * The name the owner gives the connector on claude.ai: the program's folder
 * and "owner", such as `githost owner`. The platform denies its tools to
 * agents' sessions by this name (`mcp__claude_ai_githost_owner`), which is
 * how claude.ai's connectors are named in a Claude Code session.
 */
export function connectorName(root: string): string {
  return `${basename(root)} owner`;
}

/**
 * The connector's token: minted once and kept in the program's folder,
 * readable by the owner alone, outside every agent's sandbox and every
 * repository. It is not the owner UI's token, so each can be revoked without
 * the other: deleting `connector-token` revokes it, and the next start mints
 * another, which the owner pastes into the connector again.
 */
export function connectorToken(root: string): string {
  const file = join(root, "connector-token");
  const kept = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  const token = /^apc_[A-Za-z0-9_-]{32}$/.test(kept)
    ? kept
    : "apc_" + randomBytes(24).toString("base64url");
  writeFileSync(file, token + "\n", { mode: 0o600 });
  chmodSync(file, 0o600);
  return token;
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The token a request carries: as a bearer token, or as `x-api-key`, which claude.ai's API key option can send instead. */
function presented(req: Request): string {
  const auth = req.headers.get("authorization") ?? "";
  return /^Bearer\s+/i.test(auth)
    ? auth.replace(/^Bearer\s+/i, "").trim()
    : (req.headers.get("x-api-key") ?? "").trim();
}

export interface ConnectorOptions extends OwnerServerOptions {
  token: string;
  /** Reads what sessions' transcripts gained, now. */
  keep: () => Promise<void>;
  /** The owner UI's address, for the view's links. */
  ownerUrl: () => string | null;
}

/**
 * The owner's acts and reads, as the connector's tools ask for them. The
 * message index is kept as the log grows, so a held call looks only at what
 * came after the message it holds for.
 */
function ownerPlatform(
  daemon: Daemon,
  opts: ConnectorOptions,
): OwnerPlatform & { close: () => void } {
  const store = daemon.store;
  const seqOf = new Map<string, number>();
  /** The seq of every message to the owner from anyone but the owner. */
  const toOwner: number[] = [];
  const index = (e: ProgramEvent) => {
    if (e.type !== "message.sent") return;
    seqOf.set(e.data.id, e.seq);
    if (e.actor !== "owner" && e.data.to.includes("owner")) toOwner.push(e.seq);
  };
  for (const e of store.of(["message.sent"])) index(e);
  const off = store.subscribe(index);
  const leads = () =>
    new Set<AgentId>(
      Object.values(daemon.state.agents)
        .filter((a) => a.role === "program-lead")
        .map((a) => a.id),
    );
  return {
    overview: () => daemon.overview(),
    ask: (text) => daemon.say(text),
    repliesTo: (id) => {
      const seq = seqOf.get(id);
      return seq === undefined
        ? null
        : repliesTo(store.events(seq - 1), id, leads());
    },
    leadMessages: (after) => {
      if (after === undefined) {
        const from = toOwner[Math.max(0, toOwner.length - 10)];
        return leadMessages(
          from === undefined ? [] : store.events(from - 1),
          leads(),
          null,
        );
      }
      const seq = seqOf.get(after);
      return seq === undefined
        ? null
        : leadMessages(store.events(seq), leads(), seq);
    },
    lead: () => {
      const l = programLead(daemon.state);
      return l ? { name: l.name, state: l.state } : null;
    },
    catchUp: opts.keep,
    ownerUrl: opts.ownerUrl,
    close: off,
  };
}

/**
 * The connector's endpoint, reached only through the relay. Every request must
 * carry the connector's token; one that doesn't gets a 401 and nothing else,
 * whatever it asks for. Each request is served by a fresh server, statelessly,
 * as the agents' is, and every act it makes is the owner's, recorded as having
 * come through a Claude chat.
 */
export function connectorApp(
  daemon: Daemon,
  opts: ConnectorOptions,
): { app: Hono; close: () => void } {
  const app = new Hono();
  const platform = ownerPlatform(daemon, opts);
  app.use("*", async (c, next) => {
    if (!same(presented(c.req.raw), opts.token)) {
      return c.json({ error: "the connector token is required" }, 401, {
        "WWW-Authenticate": 'Bearer realm="program-owner"',
      });
    }
    return ownerChannel.run(
      { channel: "connector", name: "Claude chat" },
      next,
    );
  });
  app.all(CONNECTOR_PATH, async (c) => {
    // Stateless: without a session id generator, each request stands alone.
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
    });
    await ownerServer(platform, opts).connect(transport);
    return transport.handleRequest(c.req.raw);
  });
  app.all("*", (c) => c.json({ error: "not found" }, 404));
  return { app, close: platform.close };
}
