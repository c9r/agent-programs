import { useEffect, useState } from 'preact/hooks';
import { LIVE, programLead } from '@ap/shared';
import { Badge, ClockContext, Meter, StatusDot, Time } from '../design/index.ts';
import { clockOf, money, useProgram, type View } from '../lib/program.ts';
import { Home } from './Home.tsx';
import { Org } from './Org.tsx';
import { Repo } from './Repo.tsx';
import { Messages } from './Messages.tsx';
import { Chat } from './Chat.tsx';
import { ThemeMenu } from './Theme.tsx';

type Route = { view: 'home' | 'org' | 'repo' | 'messages' | 'chat'; arg?: string; tab?: string };

function parse(hash: string): Route {
  const [view = 'home', arg, tab] = hash.replace(/^#\/?/, '').split('/');
  const known = ['home', 'org', 'repo', 'messages', 'chat'];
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
 * What needs the owner, everywhere in the chrome: projects to approve, and
 * messages to the owner since the owner last spoke.
 */
export function needsOwner(v: View) {
  const s = v.state;
  const approvals = Object.values(s.projects).filter((p) => !p.approvedAt);
  const lastSaid = [...s.messages].reverse().find((m) => m.from === 'owner');
  const unanswered = s.messages.filter((m) => m.to.includes('owner') && (!lastSaid || m.ts > lastSaid.ts));
  return { approvals, unanswered };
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

const SHOWN_NEEDS = 3;

export default function App() {
  const v = useProgram();
  const route = useRoute();
  const now = useNow(v.live);
  const s = v.state;
  const lead = programLead(s);
  const agents = Object.values(s.agents);
  const { approvals, unanswered } = needsOwner(v);
  const recorded = !v.live && s.seq > 0;
  useEffect(() => { document.title = s.settings ? `${s.settings.name} · Program` : 'Program'; }, [s.settings?.name]);
  // Each view starts at its top.
  useEffect(() => { document.querySelector('.main')?.scrollTo({ top: 0 }); }, [route.view]);

  const live = agents.filter((a) => LIVE.has(a.state)).length;
  const nav: Array<{ key: Route['view']; label: string; count?: number; countLabel?: string; accent?: boolean }> = [
    { key: 'home', label: 'Home' },
    { key: 'org', label: 'Org chart', count: live || undefined, countLabel: `${live} live` },
    { key: 'repo', label: 'Repository' },
    { key: 'messages', label: 'Messages', count: s.messages.length || undefined, countLabel: `${s.messages.length} messages` },
    { key: 'chat', label: 'Program lead', count: unanswered.length || undefined, countLabel: `${unanswered.length} unanswered`, accent: true },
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
              {v.live && !v.connected && s.seq > 0
                ? <span class="t-danger">Reconnecting…</span>
                : lead
                  ? <><StatusDot state={lead.state} /><span class="t-truncate">{lead.name} · {lead.state}</span></>
                  : <span>No program lead yet</span>}
              {recorded && <Badge tone="outline" title="A recorded run, replayed read-only">Recorded</Badge>}
            </div>
          </header>

          <nav class="sidebar__nav" aria-label="Views">
            {nav.map((n) => (
              <a href={`#/${n.key}`} class="sidebar__link" aria-current={route.view === n.key ? 'page' : undefined}>
                <span>{n.label}</span>
                {n.count !== undefined && (n.accent
                  ? <Badge tone="accent" count title={n.countLabel}>{n.count}</Badge>
                  : <span class="sidebar__count" title={n.countLabel}>{n.count}</span>)}
              </a>
            ))}
          </nav>

          <section class="sidebar__needs" aria-labelledby="needs-you">
            <h2 class="t-label sidebar__heading" id="needs-you">Needs you</h2>
            {approvals.map((p) => (
              <a class="need" href="#/home">
                <span class="need__kind">Approve project</span>
                <span class="need__text t-truncate">{p.name} · {money(p.budget)}</span>
              </a>
            ))}
            {unanswered.slice(-SHOWN_NEEDS).map((m) => (
              <a class="need" href="#/chat">
                <span class="need__kind">From {m.from} · <Time ts={m.ts} /></span>
                <span class="need__text t-truncate">{m.text.split('\n')[0]}</span>
              </a>
            ))}
            {unanswered.length > SHOWN_NEEDS && (
              <a class="sidebar__more" href="#/chat">{unanswered.length - SHOWN_NEEDS} earlier in the chat</a>
            )}
            {!approvals.length && !unanswered.length && <p class="sidebar__none">Nothing right now.</p>}
          </section>

          <footer class="sidebar__foot">
            <Meter label="Spent" value={<>{money(spent)} <span class="t-meta">of {money(budget)}</span></>} spent={spent} given={budget} />
            <div class="sidebar__rule" />
            <ThemeMenu />
          </footer>
        </aside>
        <main class="main">
          {route.view === 'home' && <Home v={v} />}
          {route.view === 'org' && <Org v={v} selected={route.arg} tab={route.tab} />}
          {route.view === 'repo' && <Repo v={v} repo={route.arg} />}
          {route.view === 'messages' && <Messages v={v} />}
          {route.view === 'chat' && <Chat v={v} />}
        </main>
      </div>
    </ClockContext.Provider>
  );
}
