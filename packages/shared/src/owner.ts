import type { ProgramEvent } from "./events.ts";
import type { ProgramState } from "./state.ts";
import type { Settings } from "./types.ts";

/** One entry of a session's transcript, as the owner reads it. */
export type TranscriptEntry =
  | {
      kind: "user";
      ts: string;
      text: string;
      from: "person" | "plugin" | "goal" | "system";
    }
  | { kind: "assistant"; ts: string; text: string }
  | {
      kind: "tool";
      ts: string;
      name: string;
      input: string;
      result: string | null;
      isError: boolean;
    };

/** A repository's branches against main, and main's recent history. */
export interface RepoView {
  name: string;
  branches: Array<{
    name: string;
    sha: string;
    subject: string;
    author: string;
    date: string;
    ahead: number;
    behind: number;
  }>;
  /** main's history, newest first. */
  main: Array<{
    sha: string;
    subject: string;
    author: string;
    date: string;
    parents: string[];
  }>;
}

/**
 * What the owner's pages are rendered from: the program as the daemon holds
 * it, and what it can read on the owner's behalf. The daemon hands one to the
 * UI's server with every request; the UI never builds its own copy of the
 * program.
 */
export interface ProgramReader {
  readonly state: ProgramState;
  events(after?: number): ProgramEvent[];
  subscribe(listener: (e: ProgramEvent) => void): () => void;
  /** A local agent's transcript, or null where none is on this machine. */
  transcript(name: string): Promise<TranscriptEntry[] | null>;
  repos(): Promise<string[]>;
  repo(name: string): Promise<RepoView | null>;
  /** A file on a repository's main. */
  file(repo: string, path: string): Promise<string | null>;
  /** What the owner does. Each rejects, with the reason, what the platform refuses. */
  act: OwnerActs;
}

/** The owner's acts, as the owner API takes them. */
export interface OwnerActs {
  approve(project: string, budget?: number): Promise<void>;
  startLead(lead: {
    name: string;
    brief: string;
    goal: string;
    model: string;
  }): Promise<void>;
  say(text: string): Promise<void>;
  steer(condition: string): Promise<void>;
  changeSettings(patch: Partial<Settings>): Promise<void>;
  stopAll(): Promise<void>;
}

/**
 * Who sent a request to the owner's port: the owner, a browser that sent no
 * owner token, or one whose token the daemon refuses (from before a restart).
 */
export type OwnerAccess = "owner" | "signed-out" | "refused";
