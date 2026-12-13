import { useEffect, useState } from "preact/hooks";

/**
 * The owner's color mode on this browser: System follows the device, Light and
 * Dark override it. The choice is stored in localStorage under `theme`, and the
 * page's head applies it before the first paint, so a dark page never flashes
 * light. Other tabs follow a change through the storage event. The server
 * can't know it, so the controls render as System there and take the stored
 * choice once in the browser.
 */
export type Mode = "system" | "light" | "dark";

const KEY = "theme";

function stored(): Mode {
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "dark" ? v : "system";
}

/** Sets the stored mode on the page's root; a page swap calls it too. */
export function applyMode(mode: Mode = stored()): void {
  if (mode === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
}

export function setMode(mode: Mode): void {
  if (mode === "system") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, mode);
  applyMode(mode);
  dispatchEvent(new CustomEvent("themechange"));
}

/** The stored choice, kept current across this tab and others. */
export function useMode(): Mode {
  const [mode, set] = useState<Mode>("system");
  useEffect(() => {
    const on = () => {
      const m = stored();
      applyMode(m);
      set(m);
    };
    set(stored());
    addEventListener("themechange", on);
    addEventListener("storage", on);
    return () => {
      removeEventListener("themechange", on);
      removeEventListener("storage", on);
    };
  }, []);
  return mode;
}

/** What the device asks for now, which System follows; null until known. */
export function useSystemScheme(): "light" | "dark" | null {
  const [scheme, set] = useState<"light" | "dark" | null>(null);
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)");
    const on = () => set(query.matches ? "dark" : "light");
    on();
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  }, []);
  return scheme;
}
