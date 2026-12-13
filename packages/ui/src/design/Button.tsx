import type { ButtonHTMLAttributes, ComponentChildren } from "preact";
import { Icon, type IconName } from "./Icon.tsx";

type Variant =
  | "secondary"
  | "primary"
  | "ghost"
  | "text"
  | "danger"
  | "danger-quiet"
  | "float";
type Size = "sm" | "md";

function classes(variant: Variant, size: Size, extra?: string): string {
  return [
    "btn",
    variant !== "secondary" && `btn--${variant}`,
    size === "sm" && "btn--sm",
    extra,
  ]
    .filter(Boolean)
    .join(" ");
}

type ButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "size" | "type"
> & {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  block?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  children?: ComponentChildren;
};

/**
 * An action. Secondary by default; primary for the one act a view exists for;
 * ghost in chrome; text inside running content, such as "Show all"; float for
 * a round button that floats over content, as the composer does.
 */
export function Button({
  variant = "secondary",
  size = "md",
  icon,
  block,
  type = "button",
  children,
  class: _c,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      class={classes(variant, size, block === true ? "btn--block" : undefined)}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === "sm" ? "sm" : "md"} />}
      {children}
    </button>
  );
}

/**
 * A button that is only an icon. Its label is required: it is the button's name
 * and its tooltip.
 */
export function IconButton({
  icon,
  label,
  variant = "ghost",
  size = "md",
  class: place,
  ...rest
}: Omit<ButtonProps, "children" | "icon" | "class"> & {
  icon: IconName;
  label: string;
  /** Classes placing the button, added to its own. */
  class?: string | undefined;
}) {
  return (
    <button
      type="button"
      class={classes(
        variant,
        size,
        place !== undefined && place !== ""
          ? `btn--icon ${place}`
          : "btn--icon",
      )}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={icon} size={size === "sm" ? "sm" : "md"} />
    </button>
  );
}

/** A link styled as a button, for navigation that reads as an action. */
export function LinkButton({
  href,
  variant = "secondary",
  size = "md",
  icon,
  external,
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  external?: boolean;
  children: ComponentChildren;
}) {
  return (
    <a
      class={classes(variant, size)}
      href={href}
      target={external === true ? "_blank" : undefined}
      rel={external === true ? "noreferrer" : undefined}
    >
      {icon && <Icon name={icon} size={size === "sm" ? "sm" : "md"} />}
      {children}
      {external === true && <Icon name="external" size="sm" />}
    </a>
  );
}
