import type { ComponentChildren, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'preact';

/** A labeled control. The hint follows the label in the same line, quieter. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ComponentChildren }) {
  return (
    <label class="field">
      <span class="field__label">{label}{hint && <span class="field__hint"> · {hint}</span>}</span>
      {children}
    </label>
  );
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea class="input" {...props} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select class="input" {...props} />;
}

/** A one-line text or number input. `narrow` fits a number of a few digits. */
export function TextInput({ narrow, ...props }: InputHTMLAttributes<HTMLInputElement> & { narrow?: boolean }) {
  return <input class={narrow ? 'input input--narrow' : 'input'} {...props} />;
}
