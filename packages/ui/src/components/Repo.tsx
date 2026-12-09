import { branchOf, notifiedOf, type ProgramEvent } from '@ap/shared';
import { Badge, Card, Empty, Icon, InlineText, List, ListRow, Tabs, Time } from '../design/index.ts';
import { nameOf, useFetch, type View } from '../lib/program.ts';
import { AgentLink, Names } from './bits.tsx';

interface RepoView {
  name: string;
  branches: Array<{ name: string; sha: string; subject: string; author: string; date: string; ahead: number; behind: number }>;
  main: Array<{ sha: string; subject: string; author: string; date: string; parents: string[] }>;
}

type Update = Extract<ProgramEvent, { type: 'repo.updated' }>;

const PUSHES_SHOWN = 12;

export function Repo({ v, repo }: { v: View; repo?: string }) {
  const s = v.state;
  const names = useFetch<string[]>('/api/repos');
  // The program repository first, then the deliverables.
  const repos = [...(names ?? [])].sort((a, b) => Number(b === 'program') - Number(a === 'program'));
  const current = repo ?? repos[0] ?? 'program';
  const updates = v.events.filter((e): e is Update => e.type === 'repo.updated');
  const view = useFetch<RepoView>(names?.length ? `/api/repos/${encodeURIComponent(current)}` : null, updates.length);
  const mine = updates.filter((u) => u.data.repo === current);

  const kindOf = (b: string) => (b === 'main' ? 0 : b.startsWith('project/') ? 1 : 2);
  const branches = [...(view?.branches ?? [])].filter((b) => b.name !== 'main')
    .sort((a, b) => kindOf(a.name) - kindOf(b.name) || b.date.localeCompare(a.date));
  // A branch's merge request: the first message that quotes its tip.
  const reportOf = (sha: string) => s.messages.find((m) => m.text.includes(sha.slice(0, 7)));

  return (
    <div class="page">
      <header class="page-head">
        <h1>Repository</h1>
        <p class="t-lede">
          {current === 'program'
            ? 'The program repository holds whatever the program uses to organize its work. Workers propose, project leads merge into their project branches, and the program lead curates main.'
            : <><code>{current}</code> is a deliverable. It lives apart from the program repository, which refers to it by SHA.</>}
        </p>
      </header>

      {names && !names.length ? <Card><Empty>No repositories on this machine.</Empty></Card> : <>
        {repos.length > 1 && (
          <div class="repo-tabs">
            <Tabs label="Repositories" current={current} href={(n) => `#/repo/${encodeURIComponent(n)}`}
              items={repos.map((n) => ({ key: n, label: n === 'program' ? 'program' : n }))} />
          </div>
        )}

        <div class="repo">
          <section class="repo__main" aria-labelledby="repo-main">
            <div class="section-head"><h2 id="repo-main">main</h2><span class="section-head__aside">first-parent history, newest first</span></div>
            <Card>
              {!view ? <Empty>Loading…</Empty> : (
                <List label="Commits on main">
                  {view.main.map((c) => {
                    const u = mine.find((x) => x.data.after === c.sha && branchOf(x.data.ref) === 'main');
                    const told = u ? notifiedOf(v.events, u) : [];
                    return (
                      <ListRow class="commit">
                        <code class="commit__sha">{c.sha.slice(0, 7)}</code>
                        <div class="commit__body">
                          <p class="commit__subject" data-merge={c.parents.length > 1 || undefined}><InlineText text={c.subject} /></p>
                          <p class="t-meta">{c.author} · <Time ts={c.date} /></p>
                          {u && (
                            <p class="commit__landed t-small">
                              <Icon name="landed" size="sm" />
                              <span>Landed by <AgentLink name={u.data.pusher ?? nameOf(s, u.actor)} /> · {told.length ? <>told <Names names={told} /></> : 'told no one'}</span>
                            </p>
                          )}
                        </div>
                      </ListRow>
                    );
                  })}
                </List>
              )}
            </Card>
          </section>

          <div class="repo__side">
            <section aria-labelledby="repo-branches">
              <div class="section-head"><h2 id="repo-branches">Branches</h2>{branches.length > 0 && <span class="section-head__aside t-num">{branches.length}</span>}</div>
              <Card>
                {view && !branches.length ? <Empty>Only <code>main</code> so far.</Empty> : (
                  <List label="Branches">
                    {branches.map((b) => {
                      const report = reportOf(b.sha);
                      return (
                        <ListRow class="branch">
                          <div class="branch__head">
                            <code class="branch__name t-truncate" title={b.name}>{b.name}</code>
                            {b.ahead
                              ? <span class="t-meta t-num">{b.ahead} ahead{b.behind ? `, ${b.behind} behind` : ''}</span>
                              : <Badge tone="success" title={b.behind ? `${b.behind} behind main` : undefined}>Merged</Badge>}
                          </div>
                          <p class="t-small t-secondary t-truncate" title={b.subject}><InlineText text={b.subject} /></p>
                          <p class="t-meta">
                            {b.author} · <Time ts={b.date} />
                            {report && (report.from === b.author
                              ? <> · reported to <Names names={report.to} /></>
                              : <> · reported by <AgentLink name={report.from} /> to <Names names={report.to} /></>)}
                          </p>
                        </ListRow>
                      );
                    })}
                  </List>
                )}
              </Card>
            </section>

            <section aria-labelledby="repo-pushes">
              <div class="section-head"><h2 id="repo-pushes">Pushes</h2><span class="section-head__aside">newest first</span></div>
              <Card>
                {!mine.length ? <Empty>No pushes yet.</Empty> : (
                  <List dense label="Pushes">
                    {[...mine].reverse().slice(0, PUSHES_SHOWN).map((u) => (
                      <ListRow class="push">
                        <code class="t-truncate">{branchOf(u.data.ref)}</code>
                        <span class="t-meta">by <AgentLink name={u.data.pusher ?? nameOf(s, u.actor)} /></span>
                        <span class="t-meta push__time"><Time ts={u.ts} format="clock" /></span>
                      </ListRow>
                    ))}
                  </List>
                )}
              </Card>
            </section>
          </div>
        </div>
      </>}
    </div>
  );
}
