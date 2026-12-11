import type { ComponentChildren } from 'preact';

/** One labeled setting: its name and what it means, beside its control. */
export function Setting({ name, hint, children, id }: { name: string; hint?: ComponentChildren; children: ComponentChildren; id?: string }) {
  return (
    <div class="setting">
      <div class="setting__label">
        {id ? <label class="setting__name" for={id}>{name}</label> : <span class="setting__name">{name}</span>}
        {hint && <span class="setting__hint">{hint}</span>}
      </div>
      <div class="setting__control">{children}</div>
    </div>
  );
}
