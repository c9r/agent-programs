/**
 * Reading what a live run or a capstone's harness gets back untyped: MCP tool
 * results, JSON from the daemon, the browser's DevTools protocol, a program's
 * code under test and the harness's own records, child processes' failures,
 * and Claude Code transcripts. Each arrives as unknown; these narrow it where a
 * run reads it,
 * so a shape the run didn't expect reads as absent, as optional chaining on
 * the raw value did.
 */
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import {
  CallToolResultSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** The value at a path of keys, or undefined where the path leaves objects. */
export function at(value: unknown, ...path: (string | number)[]): unknown {
  let v = value;
  for (const key of path) {
    if (!isRecord(v)) return undefined;
    v = v[key];
  }
  return v;
}

/** A string, or undefined for anything else. */
export function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** A number, or undefined for anything else. */
export function num(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

/** An array's elements that are objects; none for anything else. */
export function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

export function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

/** An array's elements that are strings; none for anything else. */
export function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

/**
 * What a failed child process said: its stderr, or where that is empty, its
 * stdout, and failing both, its error's message.
 */
export function failureText(err: unknown): string {
  const stderr = at(err, "stderr");
  if (typeof stderr === "string" && stderr !== "") return stderr;
  if (Buffer.isBuffer(stderr) && stderr.length > 0) return String(stderr);
  // Some tools, pnpm among them, print their errors to stdout, and the
  // message starts with the whole command line.
  const stdout = at(err, "stdout");
  if (typeof stdout === "string" && stdout.trim() !== "") return stdout;
  if (Buffer.isBuffer(stdout) && stdout.length > 0) return String(stdout);
  return String(at(err, "message"));
}

/** The port of a listening TCP server, from its address. */
export function portOf(address: AddressInfo | string | null): number {
  if (address === null || typeof address === "string")
    throw new Error("the server is not listening on a TCP port");
  return address.port;
}

export function parseJson(text: string): unknown {
  const value: unknown = JSON.parse(text);
  return value;
}

/**
 * A tool call's result. The SDK's return type also admits the protocol's
 * legacy `toolResult` shape, which the program's servers never send; the
 * SDK's own schema reads the current one.
 */
export function toolResult(result: unknown): CallToolResult {
  return CallToolResultSchema.parse(result);
}

/** The text of a tool result's first block, which must be text. */
export function toolText(result: unknown): string {
  const first = toolResult(result).content[0];
  if (first?.type !== "text")
    throw new Error("the tool's result has no text block first");
  return first.text;
}

/** The JSON a tool answered with, in its first text block. */
export function toolJson(result: unknown): unknown {
  return parseJson(toolText(result));
}

/** What `whoami` says, as far as the runs check it. */
export interface WhoAmIAnswer {
  name: unknown;
  supervisor: unknown;
  /** The names of the agent's reports. */
  reports: string[];
}

export function whoami(value: unknown): WhoAmIAnswer {
  return {
    name: at(value, "name"),
    supervisor: at(value, "supervisor"),
    reports: records(at(value, "reports")).map((r) => String(r.name)),
  };
}

/** A Claude Code transcript's entries, one JSON object per line. */
export function transcriptEntries(file: string): Record<string, unknown>[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map(parseJson)
    .filter(isRecord);
}

/** The text of a message's or a tool result's content: a string, or blocks. */
export function contentText(content: unknown, separator = ""): string {
  return typeof content === "string"
    ? content
    : records(content)
        .map((p) => str(p.text) ?? "")
        .join(separator);
}
