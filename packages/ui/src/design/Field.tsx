import type {
  ComponentChildren,
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "preact";
import { cx } from "./cx.ts";
import { Icon } from "./Icon.tsx";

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
        {hint && <span class="field__hint"> · {hint}</span>}
      </span>
      {children}
    </label>
  );
}

type Size = { size?: "sm" | "md" };

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea class="input" {...props} />;
}

/** A choice from a list. `sm` sits in a bar beside small controls. */
export function Select({
  size,
  class: c,
  ...props
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> & Size) {
  return (
    <select
      class={cx("input", size === "sm" && "input--sm", c as string)}
      {...(props as SelectHTMLAttributes<HTMLSelectElement>)}
    />
  );
}

/** A one-line text or number input. `narrow` fits a number of a few digits. */
export function TextInput({
  narrow,
  size,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "size"> &
  Size & { narrow?: boolean }) {
  return (
    <input
      class={cx(
        "input",
        narrow && "input--narrow",
        size === "sm" && "input--sm",
      )}
      {...(props as InputHTMLAttributes<HTMLInputElement>)}
    />
  );
}

/** A search field: the input with its icon inside, at the start. */
export function Search({
  size,
  label,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "type"> &
  Size & { label: string }) {
  return (
    <label class="search">
      <Icon name="search" size="sm" />
      <input
        class={cx("input", size === "sm" && "input--sm")}
        aria-label={label}
        autocomplete="off"
        {...({
          ...props,
          type: "search",
        } as InputHTMLAttributes<HTMLInputElement>)}
      />
    </label>
  );
}
