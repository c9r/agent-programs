/** A class list from parts, the falsy ones left out. */
export function cx(
  ...parts: Array<string | false | null | undefined | 0>
): string {
  return parts.filter(Boolean).join(" ");
}
