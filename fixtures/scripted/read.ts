/**
 * Reading what the scripted tests get back untyped: MCP tool results, JSON
 * bodies, settings files and what a scripted agent's tools answer. Each reader
 * asserts the shape it reads, so a test fails on the shape it expected rather
 * than reading past it.
 */
import assert from "node:assert/strict";
import {
  CallToolResultSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import type { InboxItem } from "../../packages/shared/src/index.ts";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `value` as an object, asserted. */
export function record(
  value: unknown,
  what = "the value",
): Record<string, unknown> {
  assert.ok(isRecord(value), `${what} is an object`);
  return value;
}

/** `value` as an array, asserted. */
export function list(value: unknown, what = "the value"): readonly unknown[] {
  assert.ok(Array.isArray(value), `${what} is an array`);
  return value;
}

/** `value` as a string, asserted. */
export function string(value: unknown, what = "the value"): string {
  assert.equal(typeof value, "string", `${what} is a string`);
  return String(value);
}

/** `value` as an array of strings, asserted. */
export function strings(value: unknown, what = "the value"): string[] {
  return list(value, what).map((v, i) => string(v, `${what}[${i}]`));
}

/**
 * What lies at `path` inside `value`: each step a key of an object or an
 * index of an array, each asserted to be there to step into.
 */
export function at(value: unknown, ...path: (string | number)[]): unknown {
  let here = value;
  const walked: (string | number)[] = [];
  for (const step of path) {
    const what = walked.length ? walked.join(".") : "the value";
    here =
      typeof step === "number"
        ? list(here, what)[step]
        : record(here, what)[step];
    walked.push(step);
  }
  return here;
}

/** A tool call's result, parsed as the protocol defines it. */
export async function tool(result: Promise<unknown>): Promise<CallToolResult> {
  return CallToolResultSchema.parse(await result);
}

/** The text of a tool result's first block, asserted to be text. */
export function text(result: CallToolResult): string {
  const first = result.content[0];
  assert.ok(first?.type === "text", "the result's first block is text");
  return first.text;
}

/** An inbox item's text, asserted to be a message's. */
export function messageText(item: InboxItem): string {
  assert.ok(item.kind === "message", `${item.id} is a message`);
  return item.text;
}

/** A goal's condition, asserted to be a goal's. */
export function goalCondition(item: InboxItem): string {
  assert.ok(item.kind === "goal", `${item.id} is a goal`);
  return item.condition;
}

/** A response's JSON body. */
export async function json(res: Response): Promise<unknown> {
  const body: unknown = await res.json();
  return body;
}
