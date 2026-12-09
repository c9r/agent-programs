import type { JSX } from 'preact';

/**
 * The system's icons: 16 px line drawings on a 16-unit grid, stroked in the
 * text color around them. Decorative unless given a label.
 */
const PATHS = {
  chevronRight: <path d="M6 3.5 10.5 8 6 12.5" />,
  external: <path d="M6.5 3.5h-3v9h9v-3M9 3h4v4M13 3 7.5 8.5" />,
  up: <path d="M8 13V3M4 7l4-4 4 4" />,
  down: <path d="M8 3v10M4 9l4 4 4-4" />,
  across: <path d="M3 8h10M9 4l4 4-4 4" />,
  info: <><circle cx="8" cy="8" r="5.75" /><path d="M8 7.25V11M8 5v.01" /></>,
  alert: <><path d="M8 2.5 14 13H2L8 2.5Z" /><path d="M8 6.5v3M8 11.25v.01" /></>,
  record: <><circle cx="8" cy="8" r="5.75" /><circle cx="8" cy="8" r="2" fill="currentColor" /></>,
  landed: <><circle cx="8" cy="8" r="2.25" /><path d="M8 1.75v4M8 10.25v4" /></>,
  goal: <><circle cx="8" cy="8" r="5.75" /><circle cx="8" cy="8" r="2.5" /></>,
} satisfies Record<string, JSX.Element>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 'md', label }: { name: IconName; size?: 'sm' | 'md'; label?: string }) {
  return (
    <svg
      class={size === 'sm' ? 'icon icon--sm' : 'icon'}
      viewBox="0 0 16 16"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {PATHS[name]}
    </svg>
  );
}
