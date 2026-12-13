/**
 * A project's hue: an OKLCH angle, and a chroma factor that is 1 for a
 * project and 0 for ink (the program lead and its own workers). An element
 * given one, with the class `.hued`, resolves --color-hue, --color-hue-text,
 * --color-hue-soft and --color-hue-wash for itself and everything inside it.
 */
export interface Hue {
  hue: number;
  chroma: number;
}

/** Ink: no project. */
export const INK: Hue = { hue: 70, chroma: 0 };

/** The style that sets a hue on a `.hued` element: data, so a style attribute. */
export function hueStyle(h: Hue): Record<string, string | number> {
  return { "--hue": h.hue, "--hue-c": h.chroma };
}
