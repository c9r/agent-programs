import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

/**
 * A long message cut to a few lines, ending on a whole line, with a toggle,
 * until the owner opens it. Short ones render whole, with no toggle at all.
 */
export function Expandable({ lines = 10, children }: { lines?: number; children: ComponentChildren }) {
  const clip = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = clip.current;
    if (!el) return;
    const check = () => setLong(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div class="expandable">
      <div ref={clip} class={open ? undefined : 'expandable__clip'} style={{ '--lines': lines }} data-long={long || undefined}>
        {children}
      </div>
      {(long || open) && (
        <button type="button" class="btn btn--text expandable__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  );
}
