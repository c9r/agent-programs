import { useEffect, useState } from 'preact/hooks';

/**
 * The owner's color mode on this browser: System follows the device, Light and
 * Dark override it. The choice is stored in localStorage under `theme`, and the
 * page's head applies it before the first paint, so a dark page never flashes
 * light. Other tabs follow a change through the storage event.
 */
export type Mode = 'system' | 'light' | 'dark';

const KEY = 'theme';

function stored(): Mode {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

function apply(mode: Mode): void {
  if (mode === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
}

export function setMode(mode: Mode): void {
  if (mode === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, mode);
  apply(mode);
  dispatchEvent(new CustomEvent('themechange'));
}

/** The stored choice, kept current across this tab and others. */
export function useMode(): Mode {
  const [mode, set] = useState<Mode>(stored);
  useEffect(() => {
    const on = () => { const m = stored(); apply(m); set(m); };
    addEventListener('themechange', on);
    addEventListener('storage', on);
    return () => { removeEventListener('themechange', on); removeEventListener('storage', on); };
  }, []);
  return mode;
}

/** What the device asks for now, which System follows. */
export function useSystemScheme(): 'light' | 'dark' {
  const query = matchMedia('(prefers-color-scheme: dark)');
  const [dark, set] = useState(query.matches);
  useEffect(() => {
    const on = () => set(query.matches);
    query.addEventListener('change', on);
    return () => query.removeEventListener('change', on);
  }, []);
  return dark ? 'dark' : 'light';
}
