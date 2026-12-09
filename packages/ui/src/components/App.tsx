import { useEffect, useState } from 'preact/hooks';
import { programLead } from '@ap/shared';
import { money, useProgram, type View } from '../lib/program.ts';
import { StateDot } from './bits.tsx';
import { Home } from './Home.tsx';
import { Org } from './Org.tsx';
import { Repo } from './Repo.tsx';
import { Messages } from './Messages.tsx';
import { Chat } from './Chat.tsx';
import { ThemeSwitch } from './Theme.tsx';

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

/** What needs the owner, everywhere in the chrome: projects to approve, and messages to the owner since the owner last spoke. */
export function needsOwner(v: View) {
  const s = v.state;
  const approvals = Object.values(s.projects).filter((p) => !p.approvedAt);
  const lastSaid = [...s.messages].reverse().find((m) => m.from === 'owner');
  const unanswered = s.messages.filter((m) => m.to.includes('owner') && (!lastSaid || m.ts > lastSaid.ts));
  return { approvals, unanswered };
}

export default function App() {
  const v = useProgram();
  const route = useRoute();
  const s = v.state;
  const lead = programLead(s);
  const { approvals, unanswered } = needsOwner(v);
  useEffect(() => { document.title = s.settings ? `${s.settings.name} · Program` : 'Program'; }, [s.settings?.name]);

  const nav: Array<[Route['view'], string, string | number | null]> = [
    ['home', 'Home', null],
    ['org', 'Org chart', Object.values(s.agents).filter((a) => ['working', 'waiting', 'idle', 'starting'].includes(a.state)).length || null],
    ['repo', 'Repository', null],
    ['messages', 'Messages', s.messages.length || null],
    ['chat', 'Program lead', null],
  ];
  const spent = Object.values(s.agents).reduce((t, a) => t + a.spent, 0);
  const budget = s.settings?.budget ?? 0;

  return (
    <div class="shell">
      <aside class="side">
        <div class="brand">
          <div class="name">{s.settings?.name ?? 'Program'}</div>
          <div class="sub">
            {lead ? <><StateDot state={lead.state} /> {lead.name} · {lead.state}</> : 'No program lead yet'}
            {!v.live && s.seq > 0 && <span class="pill" style="margin-left:auto">Recorded</span>}
          </div>
        </div>
        <nav class="nav">
          {nav.map(([key, label, count]) => (
            <a href={`#/${key}`} class={route.view === key ? 'on' : ''}>
              <span>{label}</span>
              {count !== null && <span class="count">{count}</span>}
            </a>
          ))}
        </nav>
        <div>
          <div class="side-label">Needs you</div>
          <div class="needs">
            {approvals.map((p) => (
              <a class="need" href="#/home">
                <div class="k">Approve project</div>
                <div class="t">{p.name} · {money(p.budget)}</div>
              </a>
            ))}
            {unanswered.slice(-3).map((m) => (
              <a class="need" href="#/chat">
                <div class="k">From {m.from}</div>
                <div class="t ellipsis">{m.text.split('\n')[0]}</div>
              </a>
            ))}
            {!approvals.length && !unanswered.length && <div class="need-none">Nothing right now.</div>}
          </div>
        </div>
        <div class="side-foot">
          <div class="row"><span>Spent</span><span class="num">{money(spent)} of {money(budget)}</span></div>
          <div class="bar"><i class="spent" style={{ width: `${budget ? Math.min(100, (spent / budget) * 100) : 0}%` }} /></div>
          {!v.connected && s.seq > 0 && <div class="small muted">Reconnecting…</div>}
          <ThemeSwitch />
        </div>
      </aside>
      <main class="main">
        {route.view === 'home' && <Home v={v} />}
        {route.view === 'org' && <Org v={v} selected={route.arg} tab={route.tab} />}
        {route.view === 'repo' && <Repo v={v} repo={route.arg} />}
        {route.view === 'messages' && <Messages v={v} />}
        {route.view === 'chat' && <Chat v={v} />}
      </main>
    </div>
  );
}
