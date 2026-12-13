import { Icon } from "./Icon.tsx";

/**
 * Whose a control is, as a mark. The owner has no name here, so the mark is a
 * person, not initials the UI would have to invent.
 */
export function Avatar() {
  return (
    <span class="avatar" aria-hidden="true">
      <Icon name="person" />
    </span>
  );
}
