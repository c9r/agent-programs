import { branchOf, notifiedOf, type ProgramEvent } from '@ap/shared';
import { ago, nameOf, useFetch, type View } from '../lib/program.ts';
import { AgentLink, Rich } from './bits.tsx';

interface RepoView {
  name: string;
  branches: Array<{ name: string; sha: string; subject: string; author: string; date: string; ahead: number; behind: number }>;
  main: Array<{ sha: string; subject: string; author: string; date: string; parents: string[] }>;
}

type Update = Extract<ProgramEvent, { type: 'repo.updated' }>;

export function Repo({ v, repo }: { v: View; repo?: string }) {
  const s = v.state;
  const names = useFetch<string[]>('/api/repos') ?? [];
  const current = repo ?? names[0] ?? 'program';
  const updates = v.events.filter((e): e is Update => e.type === 'repo.updated');
  const view = useFetch<RepoView>(`/api/repos/${encodeURIComponent(current)}`, updates.length);
  const mine = updates.filter((u) => u.data.repo === current);

  const kindOf = (b: string) => (b === 'main' ? 0 : b.startsWith('project/') ? 1 : 2);
  const branches = [...(view?.branches ?? [])].sort((a, b) => kindOf(a.name) - kindOf(b.name) || b.date.localeCompare(a.date));
  // A branch's merge request: the first message that quotes its tip.
  const requests = (sha: string) => s.messages.filter((m) => m.text.includes(sha.slice(0, 7)));

  return (
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Repository</h1>
          <div class="lede">
            {current === 'program'
              ? "The program repository: whatever the program uses to organize its work. Workers propose, project leads merge into their project branches, and the program lead curates main."
              : `${current}, a deliverable. It lives apart from the program repository, which refers to it by SHA.`}
          </div>
        </div>
        <div class="row">
          {names.map((n) => <a href={`#/repo/${n}`} class="btn" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', background: n === current ? 'var(--ink)' : undefined, color: n === current ? 'var(--on-ink)' : undefined, borderColor: n === current ? 'var(--ink)' : undefined }}>{n}</a>)}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: '20px', alignItems: 'start' }}>
        <div>
          <h2 style={{ marginBottom: '12px' }}>main</h2>
          <div class="card list">
            {(view?.main ?? []).map((c) => {
              const u = mine.find((x) => x.data.after === c.sha && branchOf(x.data.ref) === 'main');
              const notified = u ? notifiedOf(v.events, u) : [];
              return (
                <div class="item">
                  <div class="row" style={{ alignItems: 'baseline' }}>
                    <code class="muted">{c.sha.slice(0, 7)}</code>
                    <span class="grow" style={{ fontWeight: c.parents.length > 1 ? 550 : 400 }}><Rich text={c.subject} /></span>
                  </div>
                  <div class="small muted" style={{ marginTop: '3px', marginLeft: '62px' }}>
                    {c.author} · {ago(c.date)}
                  </div>
                  {u && (
                    <div class="small" style={{ marginTop: '6px', marginLeft: '62px', padding: '6px 10px', background: 'var(--ok-soft)', borderRadius: '6px', color: 'var(--ink-2)' }}>
                      Landed on main by <AgentLink name={u.data.pusher ?? nameOf(s, u.actor)} /> {ago(u.ts)}
                      {' · '}{notified.length ? <>told {notified.map((n, i) => <>{i ? ', ' : ''}<AgentLink name={n} /></>)}</> : 'told no one'}
                    </div>
                  )}
                </div>
              );
            })}
            {!view && <div class="empty">Loading…</div>}
          </div>
        </div>
        <div>
          <h2 style={{ marginBottom: '12px' }}>Branches</h2>
          <div class="card list">
            {branches.filter((b) => b.name !== 'main').map((b) => {
              const req = requests(b.sha)[0];
              return (
                <div class="item">
                  <div class="row">
                    <code class="grow ellipsis" style={{ fontSize: '13px', color: 'var(--ink)' }}>{b.name}</code>
                    <span class="small num muted">{b.ahead ? `${b.ahead} ahead` : 'merged'}{b.behind ? ` · ${b.behind} behind` : ''}</span>
                  </div>
                  <div class="small ink2 ellipsis" style={{ marginTop: '2px' }}>{b.subject}</div>
                  <div class="small muted">{b.author} · {ago(b.date)}{req ? <> · reported by <AgentLink name={req.from} /> to {req.to.join(', ')}</> : null}</div>
                </div>
              );
            })}
            {view && view.branches.length <= 1 && <div class="empty">Only main so far.</div>}
          </div>
          <h2 style={{ margin: '24px 0 12px' }}>Pushes</h2>
          <div class="card list">
            {[...mine].reverse().slice(0, 12).map((u) => (
              <div class="item small">
                <code>{branchOf(u.data.ref)}</code> <span class="muted">← {u.data.pusher ?? nameOf(s, u.actor)} · {ago(u.ts)}</span>
              </div>
            ))}
            {!mine.length && <div class="empty">No pushes yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
