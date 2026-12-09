import type { JSX } from 'preact';

/**
 * The system's icons: 16 px line drawings on a 16-unit grid, stroked in the
 * text color around them. Decorative unless given a label.
 */
const PATHS = {
  system: <><rect x="2" y="3" width="12" height="8.5" rx="1.5" /><path d="M5.5 14h5M8 11.5V14" /></>,
  light: <><circle cx="8" cy="8" r="2.75" /><path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" /></>,
  dark: <path d="M13.25 9.6A5.5 5.5 0 0 1 6.4 2.75a5.5 5.5 0 1 0 6.85 6.85Z" />,
  theme: <><circle cx="8" cy="8" r="5.75" /><path d="M8 2.25v11.5A5.75 5.75 0 0 0 8 2.25Z" fill="currentColor" /></>,
  check: <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />,
  chevronRight: <path d="M6 3.5 10.5 8 6 12.5" />,
  chevronUpDown: <path d="M5 6.5 8 3.5l3 3M5 9.5l3 3 3-3" />,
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
