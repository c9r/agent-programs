import type { ComponentChildren } from "preact";

/**
 * Whether a slot holds something to show, judged as JSX's `&&` always has:
 * given, and not false, empty text or zero.
 */
export function filled(node: ComponentChildren): boolean {
  return (
    node !== undefined &&
    node !== null &&
    node !== false &&
    node !== "" &&
    node !== 0
  );
}

declare const nonEmptyText: unique symbol;

/**
 * Text known to be given and not empty. Branded, so that `nonEmpty` narrows
 * only where it holds: where it doesn't, the text may still be empty.
 */
export type NonEmptyText = string & { readonly [nonEmptyText]: true };

/** Whether an optional text was given and isn't empty. */
export function nonEmpty(
  text: string | null | undefined,
): text is NonEmptyText {
  return text !== undefined && text !== null && text !== "";
}
