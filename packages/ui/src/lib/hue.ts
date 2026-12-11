import type { Agent, ProgramState } from '@ap/shared';

/**
 * Each project's hue, an OKLCH angle, so the owner can tell its agents, lanes,
 * branches and messages apart wherever they appear. Projects take hues in the
 * order they were proposed, from a sequence that puts the next hue far from
 * those already taken. It keeps clear of the clay accent and the red of
 * failure (about 20 to 55), and of yellow and olive (about 60 to 140), which
 * at these lightnesses read as mustard and khaki, not as a color.
 * The program lead and its own workers have none and draw in ink.
 */
const HUES = [250, 160, 315, 200, 345, 280, 178, 228, 330, 150, 265, 358];

export interface Hue { hue: number; chroma: number }

const INK: Hue = { hue: 70, chroma: 0 };

export function projectHues(s: ProgramState): Map<string, Hue> {
  const order = Object.values(s.projects).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return new Map(order.map((p, i) => [p.name, { hue: HUES[i % HUES.length]!, chroma: 1 }]));
}

let cache: { seq: number; projects: number; hues: Map<string, Hue> } | null = null;

/** The hue a project draws in; ink for no project. */
export function hueOf(s: ProgramState, project: string | null | undefined): Hue {
  const n = Object.keys(s.projects).length;
  if (!cache || cache.projects !== n) cache = { seq: s.seq, projects: n, hues: projectHues(s) };
  return (project && cache.hues.get(project)) || INK;
}

export function agentHue(s: ProgramState, a: Agent | undefined): Hue {
  return hueOf(s, a?.project);
}

/** The style that sets a hue on a `.hued` element. */
export function hueStyle(h: Hue): Record<string, string | number> {
  return { '--hue': h.hue, '--hue-c': h.chroma };
}
