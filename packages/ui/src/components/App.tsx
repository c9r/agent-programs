import { useEffect, useState } from 'preact/hooks';
import { LIVE, programLead } from '@ap/shared';
import { Badge, ClockContext, Meter, NavList, StatusDot, Time } from '../design/index.ts';
import { clockOf, money, useProgram, type View } from '../lib/program.ts';
import { Home } from './Home.tsx';
import { Org } from './Org.tsx';
import { Repo } from './Repo.tsx';
import { Messages } from './Messages.tsx';
import { Chat } from './Chat.tsx';
import { Settings } from './Settings.tsx';
import { SignIn } from './SignIn.tsx';
import { Account } from './Account.tsx';

type Route = { view: 'home' | 'org' | 'repo' | 'messages' | 'chat' | 'settings'; arg?: string; tab?: string };

function parse(hash: string): Route {
  const [view = 'home', arg, tab] = hash.replace(/^#\/?/, '').split('/');
  const known = ['home', 'org', 'repo', 'messages', 'chat', 'settings'];
  return { view: (known.includes(view) ? view : 'home') as Route['view'], arg: arg ? decodeURIComponent(arg) : undefined, tab };
}

export function useRoute(): Route {
  const [route, set] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => set(parse(location.hash));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}

/**
 * What is ready for the owner, everywhere in the chrome: projects proposed,
 * and what the program has said to the owner since the owner last spoke.
 * States the owner acts on when they choose, never a queue they owe.
 */
export function readyForOwner(v: View) {
  const s = v.state;
  const proposed = Object.values(s.projects).filter((p) => !p.approvedAt);
  const lastSaid = [...s.messages].reverse().find((m) => m.from === 'owner');
  const fresh = s.messages.filter((m) => m.to.includes('owner') && (!lastSaid || m.ts > lastSaid.ts));
  return { proposed, fresh };
}

/**
 * Now, ticking every half minute while the program is live, so "4m ago" stays
 * true.
 */
function useNow(live: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [live]);
  return now;
}

const SHOWN_READY = 3;

export default function App() {
  const v = useProgram();
  const route = useRoute();
  const now = useNow(v.live);
  const s = v.state;
  const lead = programLead(s);
  const agents = Object.values(s.agents);
  const { proposed, fresh } = readyForOwner(v);
  const recorded = v.access === 'recorded';
  // A browser the daemon refuses sees how to sign in, and its own settings.
  const out = v.access === 'signed-out';
  useEffect(() => { document.title = s.settings ? `${s.settings.name} · Program` : 'Program'; }, [s.settings?.name]);
  // Each view starts at its top.
  useEffect(() => { document.querySelector('.main')?.scrollTo({ top: 0 }); }, [route.view]);

  const live = agents.filter((a) => LIVE.has(a.state)).length;
  const nav: Array<{ key: Route['view']; label: string; count?: number; countLabel?: string; accent?: boolean }> = [
    { key: 'home', label: 'Home' },
    { key: 'org', label: 'Org chart', count: live || undefined, countLabel: `${live} live` },
    { key: 'repo', label: 'Repository' },
    { key: 'messages', label: 'Messages', count: s.messages.length || undefined, countLabel: `${s.messages.length} messages` },
    { key: 'chat', label: 'Program lead', count: fresh.length || undefined, countLabel: `${fresh.length} new`, accent: true },
  ];
  const spent = agents.reduce((t, a) => t + a.spent, 0);
  const budget = s.settings?.budget ?? 0;

  return (
    <ClockContext.Provider value={clockOf(v, now)}>
      <div class="shell">
        <aside class="sidebar">
          <header class="sidebar__brand">
            <div class="sidebar__name">{s.settings?.name ?? 'Program'}</div>
            <div class="sidebar__status">
              {out ? <span>Not signed in</span>
                : v.live && !v.connected && s.seq > 0
                ? <span class="t-danger">Reconnecting…</span>
                : lead
                  ? <><StatusDot state={lead.state} /><span class="t-truncate">{lead.name} · {lead.state}</span></>
                  : <span>No program lead yet</span>}
              {recorded && <Badge tone="outline" title="A recorded run, replayed read-only">Recorded</Badge>}
            </div>
          </header>

          <NavList label="Views" items={nav.map((n) => ({
            href: `#/${n.key}`,
            label: n.label,
            current: route.view === n.key,
            end: n.count === undefined ? undefined : n.accent
              ? <Badge tone="accent" count title={n.countLabel}>{n.count}</Badge>
              : <span title={n.countLabel}>{n.count}</span>,
          }))} />

          {!out && <section class="sidebar__ready" aria-labelledby="ready-for-you">
            <h2 class="t-label sidebar__heading" id="ready-for-you">Ready for you</h2>
            {proposed.map((p) => (
              <a class="ready" href="#/home">
                <span class="ready__kind">Project proposed</span>
                <span class="ready__text t-truncate">{p.name} · {money(p.budget)}</span>
              </a>
            ))}
            {fresh.slice(-SHOWN_READY).map((m) => (
              <a class="ready" href="#/chat">
                <span class="ready__kind">From {m.from} · <Time ts={m.ts} /></span>
                <span class="ready__text t-truncate">{m.text.split('\n')[0]}</span>
              </a>
            ))}
            {fresh.length > SHOWN_READY && (
              <a class="sidebar__more" href="#/chat">{fresh.length - SHOWN_READY} earlier in the chat</a>
            )}
            {!proposed.length && !fresh.length && <p class="sidebar__none">Nothing right now.</p>}
          </section>}

          <footer class="sidebar__foot">
            {!out && <Meter label="Spent" value={<>{money(spent)} <span class="t-meta">of {money(budget)}</span></>} spent={spent} given={budget} />}
            <div class="sidebar__account"><Account v={v} /></div>
          </footer>
        </aside>
        <main class="main">
          {route.view === 'settings' && <Settings v={v} section={route.arg} />}
          {out && route.view !== 'settings' && <SignIn />}
          {!out && route.view === 'home' && <Home v={v} />}
          {!out && route.view === 'org' && <Org v={v} selected={route.arg} tab={route.tab} />}
          {!out && route.view === 'repo' && <Repo v={v} repo={route.arg} />}
          {!out && route.view === 'messages' && <Messages v={v} />}
          {!out && route.view === 'chat' && <Chat v={v} />}
        </main>
      </div>
    </ClockContext.Provider>
  );
}
