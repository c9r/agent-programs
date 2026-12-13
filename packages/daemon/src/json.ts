/**
 * Reading values the daemon didn't make itself: JSON from transcripts, request
 * bodies and other processes. A parsed value is `unknown` until a check like
 * these narrows it.
 */

/** Whether a value is an object whose fields can be read. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** A field of a value, if the value is an object; undefined otherwise. */
export function field(value: unknown, name: string): unknown {
  return isRecord(value) ? value[name] : undefined;
}

/** A string field of a value; undefined for anything else. */
export function stringField(value: unknown, name: string): string | undefined {
  const v = field(value, name);
  return typeof v === "string" ? v : undefined;
}

/** A value's elements, if it is an array; undefined otherwise. */
export function arrayOf(value: unknown): readonly unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

/** Parses JSON text into a value to narrow; undefined where it isn't JSON. */
export function parseJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}
