import type { JSX } from "preact";
import { nonEmpty } from "./filled.ts";

/**
 * The system's icons: 16 px line drawings on a 16-unit grid, stroked in the
 * text color around them. Decorative unless given a label.
 */
const PATHS = {
  system: (
    <>
      <rect x="2" y="3" width="12" height="8.5" rx="1.5" />
      <path d="M5.5 14h5M8 11.5V14" />
    </>
  ),
  light: (
    <>
      <circle cx="8" cy="8" r="2.75" />
      <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" />
    </>
  ),
  dark: <path d="M13.25 9.6A5.5 5.5 0 0 1 6.4 2.75a5.5 5.5 0 1 0 6.85 6.85Z" />,
  check: <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />,
  chevronUpDown: <path d="M5 6.5 8 3.5l3 3M5 9.5l3 3 3-3" />,
  settings: (
    <>
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.75v1.6M8 12.65v1.6M1.75 8h1.6M12.65 8h1.6M3.58 3.58l1.13 1.13M11.29 11.29l1.13 1.13M3.58 12.42l1.13-1.13M11.29 4.71l1.13-1.13" />
      <circle cx="8" cy="8" r="4.25" />
    </>
  ),
  person: (
    <>
      <circle cx="8" cy="5.75" r="2.5" />
      <path d="M3.25 13.5a4.75 4.75 0 0 1 9.5 0" />
    </>
  ),
  key: (
    <>
      <circle cx="5.5" cy="10.5" r="2.75" />
      <path d="M7.5 8.5 13 3M11 5l1.75 1.75M9.5 6.5l1.25 1.25" />
    </>
  ),
  chat: (
    <path d="M2.75 4.25a1.5 1.5 0 0 1 1.5-1.5h7.5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H7l-3 2.5v-2.5h0a1.25 1.25 0 0 1-1.25-1.25Z" />
  ),
  stop: <rect x="4" y="4" width="8" height="8" rx="1.25" />,
  chevronRight: <path d="M6 3.5 10.5 8 6 12.5" />,
  external: <path d="M6.5 3.5h-3v9h9v-3M9 3h4v4M13 3 7.5 8.5" />,
  up: <path d="M8 13V3M4 7l4-4 4 4" />,
  down: <path d="M8 3v10M4 9l4 4 4-4" />,
  across: <path d="M3 8h10M9 4l4 4-4 4" />,
  info: (
    <>
      <circle cx="8" cy="8" r="5.75" />
      <path d="M8 7.25V11M8 5v.01" />
    </>
  ),
  alert: (
    <>
      <path d="M8 2.5 14 13H2L8 2.5Z" />
      <path d="M8 6.5v3M8 11.25v.01" />
    </>
  ),
  landed: (
    <>
      <circle cx="8" cy="8" r="2.25" />
      <path d="M8 1.75v4M8 10.25v4" />
    </>
  ),
  goal: (
    <>
      <circle cx="8" cy="8" r="5.75" />
      <circle cx="8" cy="8" r="2.5" />
    </>
  ),
  home: (
    <>
      <path d="M2.75 7.25 8 2.75l5.25 4.5" />
      <path d="M4.25 6.25v6.5a.5.5 0 0 0 .5.5h6.5a.5.5 0 0 0 .5-.5v-6.5" />
      <path d="M6.75 13.25v-3.5h2.5v3.5" />
    </>
  ),
  org: (
    <>
      <rect x="6" y="2.25" width="4" height="3" rx=".75" />
      <rect x="2" y="10.75" width="4" height="3" rx=".75" />
      <rect x="10" y="10.75" width="4" height="3" rx=".75" />
      <path d="M8 5.25V8M4 10.75V8h8v2.75" />
    </>
  ),
  branch: (
    <>
      <circle cx="4.5" cy="3.75" r="1.5" />
      <circle cx="4.5" cy="12.25" r="1.5" />
      <circle cx="11.5" cy="5.5" r="1.5" />
      <path d="M4.5 5.25v5.5M11.5 7c0 2.5-3 2.75-6.25 4.25" />
    </>
  ),
  messages: (
    <>
      <path d="M2.25 3.75a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H6L3.75 10.5V8.75h-.5a1 1 0 0 1-1-1Z" />
      <path d="M10.75 6.25h2a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-.5V14L10 12.25H7.25a1 1 0 0 1-1-1v-.5" />
    </>
  ),
  lead: (
    <>
      <path d="M8 2.5 9.4 5.6l3.35.35-2.5 2.25.72 3.3L8 9.8l-2.97 1.7.72-3.3-2.5-2.25 3.35-.35Z" />
    </>
  ),
  menu: <path d="M2.75 4.5h10.5M2.75 8h10.5M2.75 11.5h10.5" />,
  close: <path d="m4 4 8 8M12 4l-8 8" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.25 10.25 3.25 3.25" />
    </>
  ),
  library: (
    <>
      <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
    </>
  ),
} satisfies Record<string, JSX.Element>;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = "md",
  label,
}: {
  name: IconName;
  size?: "sm" | "md";
  label?: string;
}) {
  return (
    <svg
      class={size === "sm" ? "icon icon--sm" : "icon"}
      viewBox="0 0 16 16"
      role={nonEmpty(label) ? "img" : undefined}
      aria-label={label}
      aria-hidden={nonEmpty(label) ? undefined : true}
    >
      {PATHS[name]}
    </svg>
  );
}
