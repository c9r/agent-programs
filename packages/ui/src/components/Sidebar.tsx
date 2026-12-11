import type { ComponentChildren } from 'preact';
import { LIVE, programLead } from '@ap/shared';
import { Badge, Icon, Meter, NavList, StatusDot, Time, type IconName } from '../design/index.ts';
import { money, readyForOwner, type View } from '../lib/program.ts';
import { Provide } from './bits.tsx';

/** The views the navigation names, each with its path. */
export type Place = 'home' | 'org' | 'repo' | 'messages' | 'lead' | 'settings';
export const PATHS: Record<Exclude<Place, 'settings'>, string> = { home: '/', org: '/org', repo: '/repo', messages: '/messages', lead: '/lead' };

const SHOWN_READY = 3;

/**
 * The chrome, rendered with the page: the program's name and its lead's state,
 * the views, what is ready for the owner, the spend, and the owner's own
 * control (`account`, an island). Narrower than a desk, it is a bar over the
 * page with the rest a tap away, in a panel the menu button opens.
 */
export function Sidebar({ v, place, account }: { v: View; place: Place; account?: ComponentChildren }) {
  const s = v.state;
  const out = v.access !== 'owner';
  const lead = programLead(s);
  const agents = Object.values(s.agents);
  const { proposed, fresh } = readyForOwner(s);
  const live = agents.filter((a) => LIVE.has(a.state)).length;
  const spent = agents.reduce((t, a) => t + a.spent, 0);
  const budget = s.settings?.budget ?? 0;
  const nav: Array<{ key: Exclude<Place, 'settings'>; label: string; icon: IconName; count?: number; countLabel?: string; accent?: boolean }> = [
    { key: 'home', label: 'Home', icon: 'home' },
    { key: 'org', label: 'Org chart', icon: 'org', count: live || undefined, countLabel: `${live} live` },
    { key: 'repo', label: 'Repository', icon: 'branch' },
    { key: 'messages', label: 'Messages', icon: 'messages', count: s.messages.length || undefined, countLabel: `${s.messages.length} messages` },
    { key: 'lead', label: 'Program lead', icon: 'lead', count: fresh.length || undefined, countLabel: `${fresh.length} new`, accent: true },
  ];
  return (
    <Provide v={v}>
      <aside class="sidebar">
        <div class="sidebar__bar">
          <header class="sidebar__brand">
            <a class="sidebar__name" href="/">{out ? 'Program' : s.settings?.name ?? 'Program'}</a>
            <div class="sidebar__status">
              {out ? <span>Not signed in</span> : <>
                {/* The live script marks the page while its stream is down. */}
                <span class="sidebar__reconnecting t-danger">Reconnecting…</span>
                <span class="sidebar__state">
                  {lead ? <><StatusDot state={lead.state} /><span class="t-truncate">{lead.name} · {lead.state}</span></> : <span>No program lead yet</span>}
                </span>
              </>}
            </div>
          </header>
          <button type="button" class="sidebar__menu btn btn--ghost btn--icon" popovertarget="sidebar-panel" aria-label="Menu" title="Menu">
            <Icon name="menu" />
            {fresh.length + proposed.length > 0 && <span class="sidebar__menu-dot" aria-hidden="true" />}
          </button>
        </div>

        <div class="sidebar__panel" id="sidebar-panel" popover="auto">
          <div class="sidebar__panel-head">
            <span class="sidebar__panel-name">{out ? 'Program' : s.settings?.name ?? 'Program'}</span>
            <button type="button" class="btn btn--ghost btn--icon" popovertarget="sidebar-panel" popovertargetaction="hide" aria-label="Close" title="Close">
              <Icon name="close" />
            </button>
          </div>
          <NavList label="Views" items={nav.map((n) => ({
            href: PATHS[n.key],
            label: n.label,
            icon: n.icon,
            current: place === n.key,
            end: n.count === undefined ? undefined : n.accent
              ? <Badge tone="accent" count title={n.countLabel}>{n.count}</Badge>
              : <span title={n.countLabel}>{n.count}</span>,
          }))} />

          {!out && <section class="sidebar__ready" aria-labelledby="ready-for-you">
            <h2 class="t-label sidebar__heading" id="ready-for-you">Ready for you</h2>
            {proposed.map((p) => (
              <a class="ready" href="/">
                <span class="ready__kind">Project proposed</span>
                <span class="ready__text t-truncate">{p.name} · {money(p.budget)}</span>
              </a>
            ))}
            {fresh.slice(-SHOWN_READY).map((m) => (
              <a class="ready" href="/lead">
                <span class="ready__kind">From {m.from} · <Time ts={m.ts} /></span>
                <span class="ready__text t-truncate">{m.text.split('\n')[0]}</span>
              </a>
            ))}
            {fresh.length > SHOWN_READY && (
              <a class="sidebar__more" href="/lead">{fresh.length - SHOWN_READY} earlier in the chat</a>
            )}
            {!proposed.length && !fresh.length && <p class="sidebar__none">Nothing right now.</p>}
          </section>}

          <footer class="sidebar__foot">
            {!out && <Meter label="Spent" value={<>{money(spent)} <span class="t-meta">of {money(budget)}</span></>} spent={spent} given={budget} />}
            <div class="sidebar__account">{account}</div>
          </footer>
        </div>
      </aside>
    </Provide>
  );
}
