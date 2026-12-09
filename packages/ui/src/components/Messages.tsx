import { useState } from 'preact/hooks';
import { Card, Empty, Expandable, Icon, List, ListRow, RichText, Segmented, Time } from '../design/index.ts';
import { direction, type View } from '../lib/program.ts';
import { AgentLink, Names } from './bits.tsx';

type Dir = 'up' | 'down' | 'across';
const LABEL: Record<Dir, string> = { up: 'Up', down: 'Down', across: 'Across' };
const ICON = { up: 'up', down: 'down', across: 'across' } as const;

/**
 * Every message the platform carried, oldest first, with which way it went in
 * the org chart.
 */
export function Messages({ v }: { v: View }) {
  const s = v.state;
  const [filter, setFilter] = useState<'all' | Dir>('all');
  const rows = s.messages.map((m) => ({ m, dir: direction(s, m.from, m.to[0] ?? '') as Dir }));
  const shown = rows.filter((r) => filter === 'all' || r.dir === filter);
  const count = (d: Dir) => rows.filter((r) => r.dir === d).length;
  return (
    <div class="page">
      <header class="page-head">
        <h1>Messages</h1>
        <p class="t-lede">Reports and escalations go up; briefs and notifications come down. Every message the platform carried, oldest first.</p>
      </header>
      <div class="messages-bar">
        <Segmented label="Direction" value={filter} onChange={setFilter} items={[
          { key: 'all', label: 'All', count: rows.length },
          ...(['up', 'down', 'across'] as const).map((d) => ({ key: d, label: <><Icon name={ICON[d]} size="sm" />{LABEL[d]}</>, count: count(d), disabled: !count(d) })),
        ]} />
      </div>
      <Card>
        {shown.length ? (
          <List label="Messages">
            {shown.map(({ m, dir }) => (
              <ListRow class="message">
                <span class="message__dir" title={LABEL[dir]}><Icon name={ICON[dir]} size="sm" label={LABEL[dir]} /></span>
                <div class="message__body">
                  <p class="message__meta">
                    <AgentLink name={m.from} /> <span class="t-meta">to</span> <Names names={m.to} />
                    <span class="t-meta"> · <Time ts={m.ts} format="clock-seconds" /></span>
                  </p>
                  <Expandable lines={10}><RichText text={m.text} /></Expandable>
                </div>
              </ListRow>
            ))}
          </List>
        ) : <Empty>{rows.length ? 'No messages go this way.' : 'No messages yet.'}</Empty>}
      </Card>
    </div>
  );
}
