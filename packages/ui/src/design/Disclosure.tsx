import type { ComponentChildren } from 'preact';
import { Icon } from './Icon.tsx';

/** Long text the owner opens when they want it: a native details element. */
export function Disclosure({ summary, children }: { summary: ComponentChildren; children: ComponentChildren }) {
  return (
    <details class="disclosure">
      <summary><Icon name="chevronRight" size="sm" /><span class="t-truncate">{summary}</span></summary>
      <div class="disclosure__body">{children}</div>
    </details>
  );
}
