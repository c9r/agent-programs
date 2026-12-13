import type { ComponentChildren } from "preact";
import { Icon, type IconName } from "./Icon.tsx";
import { nonEmpty } from "./filled.ts";

const ICON: Record<"neutral" | "accent" | "danger", IconName> = {
  neutral: "info",
  accent: "info",
  danger: "alert",
};

/** A condition the owner should know, said where it applies. */
export function Callout({
  tone = "neutral",
  icon,
  title,
  children,
}: {
  tone?: "neutral" | "accent" | "danger";
  icon?: IconName;
  title?: string;
  children?: ComponentChildren;
}) {
  return (
    <div
      class={tone === "neutral" ? "callout" : `callout callout--${tone}`}
      role={tone === "danger" ? "alert" : "status"}
    >
      <Icon name={icon ?? ICON[tone]} />
      <div class="callout__body">
        {nonEmpty(title) && <div class="callout__title">{title}</div>}
        {children}
      </div>
    </div>
  );
}
