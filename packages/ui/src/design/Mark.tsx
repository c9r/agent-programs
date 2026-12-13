import type { AgentState } from "@ap/shared";
import { cx } from "./cx.ts";
import { nonEmpty } from "./filled.ts";

export type MarkShape =
  | "dot"
  | "square"
  | "ring"
  | "ring-strong"
  | "dash"
  | "diamond"
  | "area";
export type MarkTone = "hue" | "ink" | "accent" | "meter" | "reserve";

/**
 * A small shape beside text, centered on the text's x-height: a state, a
 * project's swatch, a key's entry. In its project's hue by default (inside a
 * `.hued` element; ink outside one). `breathe` for work under way. Decorative
 * unless given a label, which is then its accessible name and tooltip.
 */
export function Mark({
  shape = "dot",
  tone = "hue",
  size = "md",
  breathe,
  label,
}: {
  shape?: MarkShape;
  tone?: MarkTone | undefined;
  size?: "sm" | "md";
  breathe?: boolean | undefined;
  label?: string;
}) {
  const cls = cx(
    "mark",
    shape !== "dot" && `mark--${shape}`,
    tone !== "hue" && `mark--${tone}`,
    size === "sm" && "mark--sm",
    breathe === true && "mark--breathe",
  );
  return nonEmpty(label) ? (
    <span class={cls} role="img" aria-label={label} title={label} />
  ) : (
    <span class={cls} aria-hidden="true" />
  );
}

/** A project's swatch: a square of its hue beside its name. */
export function Swatch() {
  return <Mark shape="square" />;
}

const STATE: Record<
  AgentState | "owner",
  { label: string; shape: MarkShape; tone?: MarkTone; breathe?: boolean }
> = {
  working: { label: "Working", shape: "dot", breathe: true },
  starting: { label: "Starting", shape: "ring-strong", breathe: true },
  idle: { label: "Idle", shape: "ring" },
  stopped: { label: "Stopped", shape: "dash" },
  retired: { label: "Retired", shape: "dash" },
  failed: { label: "Failed", shape: "diamond" },
  owner: { label: "Owner", shape: "dot", tone: "accent" },
};

/**
 * An agent's state as one mark, in its project's hue: working is filled and
 * breathes a halo; starting is a ring with the same breath; idle, a session
 * between turns spending nothing, is a ring; stopped and retired are a faint
 * dash, off; failed is a red diamond. It carries the state's name for
 * assistive technology and as a tooltip; where the name matters to the eye,
 * the view prints it too.
 */
export function StatusDot({ state }: { state: AgentState | "owner" }) {
  const m = STATE[state];
  return (
    <Mark shape={m.shape} tone={m.tone} breathe={m.breathe} label={m.label} />
  );
}
