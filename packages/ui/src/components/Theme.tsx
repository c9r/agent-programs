import { useState } from 'preact/hooks';

type Choice = 'system' | 'light' | 'dark';
const KEY = 'theme';

/** Reads the owner's choice; the page's head applies it before the first paint. */
function stored(): Choice {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

/** System, Light or Dark: the page follows the system unless the owner chose. */
export function ThemeSwitch() {
  const [choice, setChoice] = useState<Choice>(stored);
  const pick = (c: Choice) => {
    setChoice(c);
    if (c === 'system') {
      localStorage.removeItem(KEY);
      delete document.documentElement.dataset.theme;
    } else {
      localStorage.setItem(KEY, c);
      document.documentElement.dataset.theme = c;
    }
  };
  return (
    <div class="theme" role="group" aria-label="Theme">
      {(['system', 'light', 'dark'] as const).map((c) => (
        <button key={c} type="button" aria-pressed={choice === c} onClick={() => pick(c)}>
          {c[0]!.toUpperCase() + c.slice(1)}
        </button>
      ))}
    </div>
  );
}
