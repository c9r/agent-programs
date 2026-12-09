import { useState } from 'preact/hooks';
import { ChoiceMenu, Icon, type MenuChoice } from '../design/index.ts';

type Choice = 'system' | 'light' | 'dark';
const KEY = 'theme';
const CHOICES: Array<MenuChoice<Choice>> = [
  { key: 'system', label: 'System', icon: 'system' },
  { key: 'light', label: 'Light', icon: 'light' },
  { key: 'dark', label: 'Dark', icon: 'dark' },
];

/**
 * Reads the owner's choice; the page's head applies it before the first paint.
 */
function stored(): Choice {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

function apply(c: Choice): void {
  if (c === 'system') {
    localStorage.removeItem(KEY);
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem(KEY, c);
    document.documentElement.dataset.theme = c;
  }
}

/**
 * The theme, chosen once per device: a quiet labeled row at the foot of the
 * sidebar, naming the current choice, that opens a menu of the three.
 */
export function ThemeMenu() {
  const [choice, setChoice] = useState<Choice>(stored);
  const current = CHOICES.find((c) => c.key === choice)!;
  return (
    <ChoiceMenu
      title="Theme"
      choices={CHOICES}
      value={choice}
      onChange={(c) => { setChoice(c); apply(c); }}
      trigger={<>
        <Icon name="theme" />
        <span>Theme</span>
        <span class="sidebar__value">{current.label}</span>
      </>}
    />
  );
}
