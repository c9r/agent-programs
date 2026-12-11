import { Fragment } from 'preact';
import { useContext, useEffect, useMemo, useState } from 'preact/hooks';
import { agentByName, type Message } from '@ap/shared';
import { Button, ClockContext, Empty, Expandable, Icon, RichText, Segmented, Time, dayLabel } from '../design/index.ts';
import { hueOf, hueStyle } from '../lib/hue.ts';
import { type View } from '../lib/program.ts';
import { AgentLink, Names } from './bits.tsx';

type Dir = 'up' | 'down' | 'across';
const LABEL: Record<Dir, string> = { up: 'Up', down: 'Down', across: 'Across' };
const PAGE = 100;

/**
 * Every message the platform carried, newest first under day headings, since
 * the owner comes here to find out why something happened: search the text,
 * narrow to one agent's messages (an address, #/messages/<agent>) or to one
 * direction in the org chart, and read on in pages.
 */
export function Messages({ v, agent }: { v: View; agent?: string }) {
  const s = v.state;
  const clock = useContext(ClockContext);
  const [filter, setFilter] = useState<'all' | Dir>('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const who = agent && (agent === 'owner' || agentByName(s, agent)) ? agent : undefined;
  const names = useMemo(() => [...new Set(s.messages.flatMap((m) => [m.from, ...m.to]))].sort((a, b) => (a === 'owner' ? -1 : b === 'owner' ? 1 : a.localeCompare(b))), [s.messages.length]);

  const q = query.trim().toLowerCase();
  const mine = who ? s.messages.filter((m) => m.from === who || m.to.includes(who)) : s.messages;
  const matching = mine.filter((m) => (filter === 'all' || m.direction === filter) && (!q || m.text.toLowerCase().includes(q)));
  const rows = [...matching].reverse();
  const page = rows.slice(0, shown);
  const count = (d: Dir) => mine.filter((m) => m.direction === d).length;
  useMatches(q, `${page.length} ${who ?? ''} ${filter}`);

  return (
    <div class="page">
      <header class="page-head">
        <h1>Messages</h1>
        <p class="t-lede">Reports and escalations go up; briefs and notifications come down. Every message the platform carried, newest first.</p>
      </header>
      <div class="messages-bar">
        <label class="search">
          <Icon name="search" size="sm" />
          <input class="input" type="search" placeholder="Search the messages" value={query} aria-label="Search the messages"
            onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setShown(PAGE); }} />
        </label>
        <select class="input messages-bar__who" aria-label="Whose messages" value={who ?? ''}
          onChange={(e) => { const n = (e.target as HTMLSelectElement).value; location.hash = n ? `#/messages/${encodeURIComponent(n)}` : '#/messages'; setShown(PAGE); }}>
          <option value="">Everyone</option>
          {names.map((n) => <option value={n}>{n}</option>)}
        </select>
        <Segmented size="sm" label="Direction" value={filter} onChange={(d) => { setFilter(d); setShown(PAGE); }} items={[
          { key: 'all', label: 'All', count: mine.length },
          ...(['up', 'down', 'across'] as const).map((d) => ({ key: d, label: <><Icon name={d} size="sm" />{LABEL[d]}</>, count: count(d), disabled: !count(d) })),
        ]} />
      </div>
      {q && <p class="messages-found t-meta" role="status">{rows.length ? `${rows.length} ${rows.length === 1 ? 'message' : 'messages'} with “${query.trim()}”` : `No message has “${query.trim()}”.`}</p>}
      {page.length ? (
        <>
          <ol class="messages" role="list" aria-label="Messages, newest first">
            {page.map((m, i) => {
              const day = new Date(m.ts).toDateString();
              const head = i === 0 || new Date(page[i - 1]!.ts).toDateString() !== day;
              return (
                <Fragment key={m.id}>
                  {head && <li class="messages__day t-label">{dayLabel(m.ts, clock)}</li>}
                  <MessageRow v={v} m={m} />
                </Fragment>
              );
            })}
          </ol>
          {rows.length > shown && (
            <div class="messages__more">
              <Button onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} older</Button>
              <span class="t-meta">{shown} of {rows.length}</span>
            </div>
          )}
        </>
      ) : !q && <Empty>{s.messages.length ? 'No messages go this way.' : 'No messages yet.'}</Empty>}
    </div>
  );
}

/**
 * Marks what the search found in the messages shown, with the CSS Custom
 * Highlight API, so the text is never rewritten to mark it.
 */
function useMatches(q: string, shown: string): void {
  useEffect(() => {
    const registry = (globalThis.CSS as { highlights?: Map<string, unknown> } | undefined)?.highlights;
    if (!registry || typeof Highlight === 'undefined') return;
    registry.delete('search');
    if (!q) return;
    const ranges: Range[] = [];
    const walker = document.createTreeWalker(document.querySelector('.messages') ?? document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent?.toLowerCase() ?? '';
      for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
        const r = new Range();
        r.setStart(n, i);
        r.setEnd(n, i + q.length);
        ranges.push(r);
      }
    }
    registry.set('search', new Highlight(...ranges));
    return () => { registry.delete('search'); };
  }, [q, shown]);
}

function MessageRow({ v, m }: { v: View; m: Message }) {
  const s = v.state;
  const from = m.from === 'owner' ? undefined : agentByName(s, m.from);
  const dir = m.direction as Dir;
  return (
    <li class="message hued arrives" style={hueStyle(hueOf(s, from?.project))} data-owner={m.from === 'owner' || m.to.includes('owner') || undefined}>
      <p class="message__meta">
        <span class="message__time t-meta"><Time ts={m.ts} format="time" /></span>
        <span class="message__who">
          <AgentLink name={m.from} />
          <span class="message__dir" title={`${LABEL[dir]} the org chart`}><Icon name={dir} size="sm" label={LABEL[dir]} /></span>
          <span><Names names={m.to} />{m.via && <span class="t-meta"> · via {m.via}</span>}</span>
        </span>
      </p>
      <div class="message__body">
        <Expandable lines={8}><RichText class="t-prose t-prose--compact" text={m.text} /></Expandable>
      </div>
    </li>
  );
}
