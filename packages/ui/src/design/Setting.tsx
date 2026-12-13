import type { ComponentChildren } from "preact";
import { filled, nonEmpty } from "./filled.ts";

/** One labeled setting: its name and what it means, beside its control. */
export function Setting({
  name,
  hint,
  children,
  id,
}: {
  name: string;
  hint?: ComponentChildren;
  children: ComponentChildren;
  id?: string;
}) {
  return (
    <div class="setting">
      <div class="setting__label">
        {nonEmpty(id) ? (
          <label class="setting__name" for={id}>
            {name}
          </label>
        ) : (
          <span class="setting__name">{name}</span>
        )}
        {filled(hint) && <span class="setting__hint">{hint}</span>}
      </div>
      <div class="setting__control">{children}</div>
    </div>
  );
}

/**
 * Settings that belong together, divided by hairlines. `apart` sets a group
 * apart from the ones before it, under a rule: the last resort goes there.
 * `dirty` tells the page's live refresh to leave the group be while a change
 * in it is unsaved.
 */
export function SettingsGroup({
  apart,
  dirty,
  children,
}: {
  apart?: boolean;
  dirty?: boolean;
  children: ComponentChildren;
}) {
  return (
    <div
      class={
        apart === true
          ? "settings-group settings-group--apart"
          : "settings-group"
      }
      data-ui-dirty={dirty === true ? "" : undefined}
    >
      {children}
    </div>
  );
}
