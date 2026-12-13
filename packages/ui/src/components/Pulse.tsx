import { useContext } from "preact/hooks";
import { LIVE, agentByName } from "@ap/shared";
import {
  ClockContext,
  Key,
  Lane,
  Mark,
  Section,
  SegmentedLinks,
  Swatch,
  formatTime,
} from "../design/index.ts";
import { hueOf, hueStyle } from "../lib/hue.ts";
import {
  activityOf,
  density,
  spansOf,
  streamsOf,
  tickLabel,
  ticks,
  type Activity,
  type Span,
} from "../lib/pulse.ts";
import type { View } from "../lib/program.ts";
import { nonEmpty } from "../design/filled.ts";

const HOUR = 3_600_000;
export type Range = "6h" | "24h" | "all";
const SPAN: Record<Exclude<Range, "all">, number> = {
  "6h": 6 * HOUR,
  "24h": 24 * HOUR,
};
/**
 * Bins across the plot. The page is drawn on the server, which doesn't know
 * the window's width, so the plot is drawn in its own units and stretched to
 * the width it gets: about 3 px a bin on a desk, fine enough to show a turn,
 * coarse enough to read as a shape.
 */
const BINS = 330;
/** The plot's width on a desk, which the time axis is spaced for. */
const AXIS_WIDTH = 990;
const LANE = 36;

/** A lane's area: a step line over the bins, closed to the baseline. */
function areaPath(
  values: number[],
  height: number,
  max: number,
): { area: string; line: string } {
  let line = "";
  values.forEach((v, i) => {
    const y = height - (Math.min(v, max) / max) * (height - 2);
    line += `${i === 0 ? "M" : "L"}${i},${y.toFixed(1)}L${i + 1},${y.toFixed(1)}`;
  });
  return { line, area: `${line}L${values.length},${height}L0,${height}Z` };
}

/** How many of a stream's agents were working at each bin's middle, for the reading under the pointer. */
function countsAt(spans: Span[][], from: number, to: number): string {
  const w = (to - from) / BINS;
  const out: number[] = [];
  for (let i = 0; i < BINS; i++) {
    const t = from + (i + 0.5) * w;
    out.push(
      spans.filter((ss) => ss.some((sp) => sp.start <= t && sp.end >= t))
        .length,
    );
  }
  return out.join(",");
}

const pct = (n: number) => `${(Math.max(0, Math.min(1, n)) * 100).toFixed(3)}%`;

/**
 * The program's pulse: a lane per stream (the lead's own, then each project, in
 * its hue) showing how many of its agents were working over time, what landed
 * on a main as marks along it, and, in a lane above, when the owner and the
 * program lead spoke. One look says whether the program is moving, where, and
 * since when it isn't. Drawn on the server; the range is part of the address,
 * and the page's script reads the moment under the pointer.
 */
export function Pulse({
  v,
  range: asked,
  href,
}: {
  v: View;
  range: string | null;
  href: (r: Range) => string;
}) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const end = clock.now;
  const a = activityOf(s, v.events);
  const runSpan = Math.max(end - a.first, HOUR / 4);
  const fallback: Range = runSpan > SPAN["24h"] ? "24h" : "all";
  const range: Range =
    asked === "6h" && runSpan > SPAN["6h"]
      ? "6h"
      : asked === "24h" && runSpan > SPAN["24h"]
        ? "24h"
        : asked === "all"
          ? "all"
          : fallback;
  const from = range === "all" ? a.first : end - Math.min(SPAN[range], runSpan);
  const streams = streamsOf(s);

  const lanes = streams.map((st) => {
    const spans = st.agents.map((ag) => spansOf(a, ag.id, end));
    return { st, spans, values: density(spans, from, end, BINS) };
  });
  const max = Math.max(1, ...lanes.flatMap((l) => l.values));
  const ceiling = Math.ceil(max);

  const x = (t: number) => pct((t - from) / (end - from));
  const axis = ticks(from, end, AXIS_WIDTH);
  const step = axis.length > 1 ? axis[1]! - axis[0]! : HOUR;
  const height = LANE * (lanes.length + 1);

  // What landed on a deliverable's main; the program repository's main moves
  // with every record the lead curates, which would bury the work.
  const landingsOf = (project: string | null) =>
    a.landings.filter((l) => {
      if (!l.deliverable || l.ts < from || l.ts > end) return false;
      const by = nonEmpty(l.pusher) ? agentByName(s, l.pusher) : undefined;
      return (by?.project ?? null) === project;
    });
  const words = a.words.filter((w) => w.ts >= from && w.ts <= end);

  return (
    <Section
      id="pulse"
      class="pulse"
      title="Pulse"
      aside={
        <>
          <span class="pulse__about">
            agents working in each stream, and what landed on main
          </span>
          <span class="pulse__reading" />
        </>
      }
      end={
        <SegmentedLinks
          size="sm"
          label="Time range"
          value={range}
          href={href}
          items={[
            { key: "6h", label: "6h", disabled: runSpan <= SPAN["6h"] },
            { key: "24h", label: "24h", disabled: runSpan <= SPAN["24h"] },
            { key: "all", label: "All" },
          ]}
        />
      }
    >
      <div class="pulse__grid">
        <div class="pulse__labels" aria-hidden="true">
          <div class="pulse__label pulse__label--talk">
            <span class="pulse__name">You and the lead</span>
          </div>
          {lanes.map(({ st, spans }) => {
            const now = st.agents.filter((ag) => ag.state === "working").length;
            const any = st.agents.some((ag) => LIVE.has(ag.state));
            return (
              <a
                class="pulse__label hued"
                style={hueStyle(hueOf(s, st.project))}
                href={`/org/${encodeURIComponent((st.agents.find((ag) => ag.role !== "worker") ?? st.agents[0])?.name ?? "")}`}
                data-ended={!any || undefined}
                data-counts={countsAt(spans, from, end)}
                data-now={now}
              >
                <Swatch />
                <span class="pulse__name">{st.label}</span>
                <span
                  class="pulse__count t-num"
                  title={now ? `${now} working` : undefined}
                >
                  {now || ""}
                </span>
              </a>
            );
          })}
        </div>
        <div class="pulse__plot" data-from={from} data-to={end}>
          <svg
            class="pulse__svg"
            width="100%"
            height={height + 22}
            role="img"
            aria-label={`Agents working per stream from ${new Date(from).toLocaleString()} to ${new Date(end).toLocaleString()}`}
          >
            {axis.map((t) => (
              <line
                class="pulse__tick"
                x1={x(t)}
                x2={x(t)}
                y1={0}
                y2={height}
              />
            ))}
            <g class="pulse__talk">
              <line
                class="pulse__base"
                x1="0"
                x2="100%"
                y1={LANE - 0.5}
                y2={LANE - 0.5}
              />
              {words.map((w) => (
                <circle
                  class={`pulse__word pulse__word--${w.from}`}
                  cx={x(w.ts)}
                  cy={LANE - 9}
                  r={w.from === "owner" ? 3.5 : 3}
                >
                  <title>
                    {w.from === "owner" ? "You" : "The lead"},{" "}
                    {formatTime(new Date(w.ts).toISOString(), clock, "clock")}:{" "}
                    {w.text.slice(0, 140)}
                  </title>
                </circle>
              ))}
            </g>
            {lanes.map(({ st, values }, i) => {
              const top = LANE * (i + 1) + 4;
              const h = LANE - 4;
              const { area, line } = areaPath(values, h, ceiling);
              return (
                <g class="hued" style={hueStyle(hueOf(s, st.project))}>
                  <svg
                    x="0"
                    y={top}
                    width="100%"
                    height={h}
                    viewBox={`0 0 ${BINS} ${h}`}
                    preserveAspectRatio="none"
                    overflow="visible"
                  >
                    <path class="pulse__area" d={area} />
                    <path
                      class="pulse__line"
                      d={line}
                      vector-effect="non-scaling-stroke"
                    />
                  </svg>
                  <line
                    class="pulse__base"
                    x1="0"
                    x2="100%"
                    y1={top + h - 0.5}
                    y2={top + h - 0.5}
                  />
                  {landingsOf(st.project).map((l) => (
                    <circle
                      class="pulse__landing"
                      cx={x(l.ts)}
                      cy={top + h - 0.5}
                      r={2.75}
                    >
                      <title>
                        {l.pusher ?? "Someone"} landed {l.sha.slice(0, 7)} on{" "}
                        {l.repo}:main,{" "}
                        {formatTime(
                          new Date(l.ts).toISOString(),
                          clock,
                          "clock",
                        )}
                        {nonEmpty(l.subject) ? ` · ${l.subject}` : ""}
                      </title>
                    </circle>
                  ))}
                </g>
              );
            })}
            {/* A label at either end of the axis keeps inside the plot. */}
            <g class="pulse__axis">
              {axis.map((t, i) => {
                const at = (t - from) / (end - from);
                return (
                  <text
                    x={x(t)}
                    y={height + 15}
                    text-anchor={
                      at > 0.97 ? "end" : at < 0.03 ? "start" : "middle"
                    }
                    class={
                      i % 2
                        ? "pulse__tick-label pulse__tick-label--odd"
                        : i % 4
                          ? "pulse__tick-label pulse__tick-label--even"
                          : "pulse__tick-label"
                    }
                  >
                    {tickLabel(t, step)}
                  </text>
                );
              })}
            </g>
            <line
              class="pulse__now"
              x1="100%"
              x2="100%"
              y1={0}
              y2={height}
              transform="translate(-0.75 0)"
            />
            <line class="pulse__hover" x1="0" x2="0" y1={0} y2={height} />
          </svg>
        </div>
      </div>
      <Key
        class="pulse__key"
        items={[
          {
            mark: <Mark shape="area" />,
            label: `agents working, up to ${ceiling} at once`,
          },
          {
            mark: <Mark size="sm" tone="ink" />,
            label: "landed on a deliverable’s main",
          },
          {
            mark: <Mark size="sm" tone="accent" />,
            label: "you wrote to the lead",
          },
          {
            mark: <Mark size="sm" shape="ring" tone="ink" />,
            label: "it reported to you",
          },
        ]}
      />
    </Section>
  );
}

/** The window an agent's lane covers: the last day, or the whole run if shorter. */
export function laneWindow(
  a: Activity,
  end: number,
): { from: number; to: number } {
  return {
    from: Math.max(a.first, end - SPAN["24h"]),
    to: Math.max(end, a.first + 1),
  };
}

/**
 * One agent's activity as a strip: its working spans over the window, in its
 * project's hue, on a hairline track. The org chart sets one in each row, so
 * the tree also says who has been busy and who has gone quiet.
 */
export function AgentLane({
  a,
  id,
  from,
  to,
}: {
  a: Activity;
  id: string;
  from: number;
  to: number;
}) {
  const spans = spansOf(a, id, to).filter(
    (sp) => sp.end > from && sp.start < to,
  );
  const at = (t: number) =>
    ((Math.max(from, Math.min(to, t)) - from) / (to - from)) * 100;
  const busy = spans.reduce(
    (t, sp) => t + Math.min(sp.end, to) - Math.max(sp.start, from),
    0,
  );
  const share = Math.round((busy / (to - from)) * 100);
  return (
    <Lane
      spans={spans.map((sp) => ({ from: at(sp.start), to: at(sp.end) }))}
      label={`Working ${share}% of the time shown`}
      title={`Working ${share}% of the ${to - from >= SPAN["24h"] ? "last day" : "run"}`}
    />
  );
}

export type { Activity };
