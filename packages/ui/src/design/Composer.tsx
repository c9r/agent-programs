import type { ComponentChildren } from "preact";
import { Button } from "./Button.tsx";
import { Icon, type IconName } from "./Icon.tsx";

/**
 * The box the owner writes in. Enter sends and Shift+Enter breaks the line, as
 * in any chat; the bar under the text holds the mode and the send button.
 */
export function Composer({
  value,
  onInput,
  onSend,
  placeholder,
  label,
  action,
  busy,
  children,
}: {
  value: string;
  onInput: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  label: string;
  action: string;
  busy?: boolean;
  children?: ComponentChildren;
}) {
  const ready = Boolean(value.trim()) && !busy;
  return (
    <div class="composer">
      <textarea
        class="composer__input"
        rows={2}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            if (ready) onSend();
          }
        }}
      />
      <div class="composer__bar">
        <div class="composer__note">{children}</div>
        <Button variant="primary" disabled={!ready} onClick={onSend}>
          {action}
        </Button>
      </div>
    </div>
  );
}

/**
 * What stands where the composer would when the owner can't write: the same
 * box, holding a note that says why.
 */
export function ComposerNote({
  icon = "info",
  title,
  children,
}: {
  icon?: IconName;
  title: string;
  children?: ComponentChildren;
}) {
  return (
    <div class="composer composer--note" role="status">
      <Icon name={icon} />
      <div class="composer__note-body">
        <div class="composer__note-title">{title}</div>
        {children}
      </div>
    </div>
  );
}
