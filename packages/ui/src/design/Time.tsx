import { createContext } from 'preact';
import { useContext } from 'preact/hooks';

/**
 * When the page reads time from. In a live program that is now, and times read
 * as "4m ago". In a recorded run "now" means nothing, so times read as the
 * clock time they happened, with the date where it isn't the run's last.
 */
export interface Clock { live: boolean; now: number }
export const ClockContext = createContext<Clock>({ live: true, now: Date.now() });

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export type TimeStyle = 'relative' | 'clock' | 'clock-seconds' | 'time';

/**
 * relative: "4m ago" when live, else the clock. clock: "11:52 PM", with the
 * date when it isn't the reference day. clock-seconds: the same, to the second,
 * for logs. time: the clock alone, for lists grouped under dates.
 */
export function formatTime(ts: string, clock: Clock, style: TimeStyle): string {
  const t = new Date(ts);
  const ref = new Date(clock.now);
  if (style === 'relative' && clock.live) {
    const s = Math.max(0, Math.round((clock.now - t.getTime()) / 1000));
    if (s < 45) return 'just now';
    if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
    if (s < 86400 && sameDay(t, ref)) return `${Math.round(s / 3600)}h ago`;
  }
  const time = t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: style === 'clock-seconds' ? '2-digit' : undefined });
  if (style === 'time' || sameDay(t, ref)) return time;
  return `${t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

/**
 * A day, as a heading over the times under it: "Today", "Yesterday" or "Dec 8"
 * live; "Dec 8" in a recorded run.
 */
export function dayLabel(ts: string, clock: Clock): string {
  const t = new Date(ts);
  const ref = new Date(clock.now);
  if (clock.live && sameDay(t, ref)) return 'Today';
  if (clock.live && sameDay(t, new Date(clock.now - 86_400_000))) return 'Yesterday';
  return t.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * A moment, as the owner reads it here; the full date and time is its tooltip.
 */
export function Time({ ts, format = 'relative' }: { ts: string; format?: TimeStyle }) {
  const clock = useContext(ClockContext);
  const full = new Date(ts).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' });
  return <time class="time" dateTime={ts} title={full}>{formatTime(ts, clock, format)}</time>;
}
