import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { LIVE, agentByName } from '@ap/shared';
import { ClockContext, Segmented, formatTime } from '../design/index.ts';
import { hueOf, hueStyle } from '../lib/hue.ts';
import { activityOf, density, spansOf, streamsOf, tickLabel, ticks, type Activity } from '../lib/pulse.ts';
import type { View } from '../lib/program.ts';

const HOUR = 3_600_000;
type Range = '6h' | '24h' | 'all';
const SPAN: Record<Exclude<Range, 'all'>, number> = { '6h': 6 * HOUR, '24h': 24 * HOUR };
/** Pixels per bin: fine enough to show a turn, coarse enough to read as a shape. */
const BIN_PX = 3;

function useWidth<T extends HTMLElement>(): [preact.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** A lane's area: a step line over the bins, closed to the baseline. */
function areaPath(values: number[], width: number, height: number, max: number): { area: string; line: string } {
  const bw = width / values.length;
  let line = '';
  values.forEach((v, i) => {
    const y = height - (Math.min(v, max) / max) * (height - 2);
    line += `${i === 0 ? 'M' : 'L'}${(i * bw).toFixed(1)},${y.toFixed(1)}L${((i + 1) * bw).toFixed(1)},${y.toFixed(1)}`;
  });
  return { line, area: `${line}L${width},${height}L0,${height}Z` };
}

/**
 * The program's pulse: a lane per stream (the lead's own, then each project, in
 * its hue) showing how many of its agents were working over time, what landed
 * on a main as marks along it, and, in a lane above, when the owner and the
 * program lead spoke. One look says whether the program is moving, where, and
 * since when it isn't.
 */
export function Pulse({ v }: { v: View }) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const end = clock.now;
  const a = activityOf(s, v.events);
  const runSpan = Math.max(end - a.first, HOUR / 4);
  const [range, setRange] = useState<Range>(runSpan > SPAN['24h'] ? '24h' : 'all');
  const from = range === 'all' ? a.first : end - Math.min(SPAN[range], runSpan);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const streams = streamsOf(s);
  const bins = Math.max(1, Math.floor(width / BIN_PX));

  const lanes = useMemo(() => streams.map((st) => ({
    st,
    values: density(st.agents.map((ag) => spansOf(a, ag.id, end)), from, end, bins),
  })), [a, v.events.length, from, end, bins, streams.length]);
  const max = Math.max(1, ...lanes.flatMap((l) => l.values));
  const ceiling = Math.ceil(max);

  const x = (t: number) => ((t - from) / (end - from)) * width;
  const laneH = 36;
  const axis = ticks(from, end, width);
  const step = axis.length > 1 ? axis[1]! - axis[0]! : HOUR;
  const at = hover === null ? null : from + (hover / width) * (end - from);

  // What landed on a deliverable's main; the program repository's main moves
  // with every record the lead curates, which would bury the work.
  const landingsOf = (project: string | null) => a.landings.filter((l) => {
    if (!l.deliverable || l.ts < from || l.ts > end) return false;
    const by = l.pusher ? agentByName(s, l.pusher) : undefined;
    return (by?.project ?? null) === project;
  });
  const words = a.words.filter((w) => w.ts >= from && w.ts <= end);

  return (
    <section class="pulse" aria-labelledby="pulse">
      <div class="section-head">
        <h2 id="pulse">Pulse</h2>
        <span class="section-head__aside">
          {at !== null ? formatTime(new Date(at).toISOString(), clock, 'clock') : 'agents working in each stream, and what landed on main'}
        </span>
        <span class="section-head__end">
          <Segmented size="sm" label="Time range" value={range} onChange={setRange} items={[
            { key: '6h', label: '6h', disabled: runSpan <= SPAN['6h'] },
            { key: '24h', label: '24h', disabled: runSpan <= SPAN['24h'] },
            { key: 'all', label: 'All' },
          ]} />
        </span>
      </div>
      <div class="pulse__grid">
        <div class="pulse__labels" aria-hidden="true">
          <div class="pulse__label pulse__label--talk"><span class="pulse__name">you and the lead</span></div>
          {lanes.map(({ st }) => {
            // Under the pointer, how many of the stream's agents were working at
            // that moment; otherwise how many are now.
            const shown = at !== null
              ? st.agents.filter((ag) => spansOf(a, ag.id, end).some((sp) => sp.start <= at && sp.end >= at)).length
              : st.agents.filter((ag) => ag.state === 'working').length;
            const any = st.agents.some((ag) => LIVE.has(ag.state));
            return (
              <a class="pulse__label hued" style={hueStyle(hueOf(s, st.project))} href={`#/org/${encodeURIComponent((st.agents.find((ag) => ag.role !== 'worker') ?? st.agents[0])?.name ?? '')}`} data-ended={!any || undefined}>
                <span class="pulse__swatch" />
                <span class="pulse__name">{st.label}</span>
                <span class="pulse__count t-num" title={shown ? `${shown} working` : undefined}>{shown || ''}</span>
              </a>
            );
          })}
        </div>
        <div class="pulse__plot" ref={ref}
          onPointerMove={(e) => setHover(Math.max(0, Math.min(width, e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left)))}
          onPointerLeave={() => setHover(null)}>
          {width > 0 && (
            <svg class="pulse__svg" width={width} height={laneH * (lanes.length + 1) + 22} role="img"
              aria-label={`Agents working per stream from ${new Date(from).toLocaleString()} to ${new Date(end).toLocaleString()}`}>
              {axis.map((t) => <line class="pulse__tick" x1={x(t)} x2={x(t)} y1={0} y2={laneH * (lanes.length + 1)} />)}
              <g class="pulse__talk">
                <line class="pulse__base" x1={0} x2={width} y1={laneH - 0.5} y2={laneH - 0.5} />
                {words.map((w) => (
                  <circle class={`pulse__word pulse__word--${w.from}`} cx={x(w.ts)} cy={laneH / 2} r={w.from === 'owner' ? 3.5 : 3}>
                    <title>{w.from === 'owner' ? 'You' : 'The lead'}, {formatTime(new Date(w.ts).toISOString(), clock, 'clock')}: {w.text.slice(0, 140)}</title>
                  </circle>
                ))}
              </g>
              {lanes.map(({ st, values }, i) => {
                const top = laneH * (i + 1);
                const { area, line } = areaPath(values, width, laneH - 4, ceiling);
                return (
                  <g class="hued" style={hueStyle(hueOf(s, st.project))} transform={`translate(0 ${top + 4})`}>
                    <path class="pulse__area" d={area} />
                    <path class="pulse__line" d={line} />
                    <line class="pulse__base" x1={0} x2={width} y1={laneH - 4.5} y2={laneH - 4.5} />
                    {landingsOf(st.project).map((l) => (
                      <circle class="pulse__landing" cx={x(l.ts)} cy={laneH - 4.5} r={2.75}>
                        <title>{l.pusher ?? 'Someone'} landed {l.sha.slice(0, 7)} on {l.repo}:main, {formatTime(new Date(l.ts).toISOString(), clock, 'clock')}{l.subject ? ` · ${l.subject}` : ''}</title>
                      </circle>
                    ))}
                  </g>
                );
              })}
              <g class="pulse__axis" transform={`translate(0 ${laneH * (lanes.length + 1) + 15})`}>
                {axis.map((t) => <text x={x(t)} text-anchor="middle">{tickLabel(t, step)}</text>)}
              </g>
              {clock.live && <line class="pulse__now" x1={width - 0.75} x2={width - 0.75} y1={0} y2={laneH * (lanes.length + 1)} />}
              {hover !== null && <line class="pulse__hover" x1={hover} x2={hover} y1={0} y2={laneH * (lanes.length + 1)} />}
            </svg>
          )}
        </div>
      </div>
      <p class="pulse__key t-meta">
        <span class="pulse__key-item"><span class="pulse__key-area" />agents working, up to {ceiling} at once</span>
        <span class="pulse__key-item"><span class="pulse__key-landed" />landed on a deliverable's main</span>
        <span class="pulse__key-item"><span class="pulse__key-word" />you wrote to the lead</span>
        <span class="pulse__key-item"><span class="pulse__key-word pulse__key-word--lead" />it reported to you</span>
      </p>
    </section>
  );
}

/** The window an agent's lane covers: the last day, or the whole run if shorter. */
export function laneWindow(a: Activity, end: number): { from: number; to: number } {
  return { from: Math.max(a.first, end - SPAN['24h']), to: Math.max(end, a.first + 1) };
}

/**
 * One agent's activity as a strip: its working spans over the window, in its
 * project's hue, on a hairline track. The org chart sets one in each row, so
 * the tree also says who has been busy and who has gone quiet.
 */
export function AgentLane({ a, id, from, to }: { a: Activity; id: string; from: number; to: number }) {
  const spans = spansOf(a, id, to).filter((sp) => sp.end > from && sp.start < to);
  const pct = (t: number) => ((Math.max(from, Math.min(to, t)) - from) / (to - from)) * 100;
  const busy = spans.reduce((t, sp) => t + Math.min(sp.end, to) - Math.max(sp.start, from), 0);
  return (
    <span class="lane" role="img" aria-label={`Working ${Math.round((busy / (to - from)) * 100)}% of the time shown`}
      title={`Working ${Math.round((busy / (to - from)) * 100)}% of the ${to - from >= SPAN['24h'] ? 'last day' : 'run'}`}>
      {spans.map((sp) => <span class="lane__span" style={{ '--from': pct(sp.start), '--to': pct(sp.end) }} />)}
    </span>
  );
}

export type { Activity };
