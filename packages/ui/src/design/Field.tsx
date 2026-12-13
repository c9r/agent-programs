import type {
  ComponentChildren,
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "preact";
import { cx } from "./cx.ts";
import { Icon } from "./Icon.tsx";
import { nonEmpty } from "./filled.ts";

/** A labeled control. The hint follows the label in the same line, quieter. */
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ComponentChildren;
}) {
  return (
    <label class="field">
      <span class="field__label">
        {label}
        {nonEmpty(hint) && <span class="field__hint"> · {hint}</span>}
      </span>
      {children}
    </label>
  );
}

type Size = { size?: "sm" | "md" };

/**
 * Omit, member by member: preact's attribute types are unions (a select with
 * `multiple` or without), which a plain Omit flattens into a type neither
 * member fits.
 */
type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea class="input" {...props} />;
}

/** A choice from a list. `sm` sits in a bar beside small controls. */
export function Select({
  size,
  class: c,
  ...props
}: Without<SelectHTMLAttributes<HTMLSelectElement>, "size" | "class"> &
  Size & { class?: string | undefined }) {
  return (
    <select class={cx("input", size === "sm" && "input--sm", c)} {...props} />
  );
}

/** A one-line text or number input. `narrow` fits a number of a few digits. */
export function TextInput({
  narrow,
  size,
  ...props
}: Without<InputHTMLAttributes<HTMLInputElement>, "size"> &
  Size & { narrow?: boolean }) {
  return (
    <input
      class={cx(
        "input",
        narrow === true && "input--narrow",
        size === "sm" && "input--sm",
      )}
      {...props}
    />
  );
}

/** A search field: the input with its icon inside, at the start. */
export function Search({
  size,
  label,
  ...props
}: Without<
  Extract<InputHTMLAttributes<HTMLInputElement>, { type: "search" }>,
  "size" | "type"
> &
  Size & { label: string }) {
  return (
    <label class="search">
      <Icon name="search" size="sm" />
      <input
        class={cx("input", size === "sm" && "input--sm")}
        aria-label={label}
        autocomplete="off"
        {...props}
        type="search"
      />
    </label>
  );
}
