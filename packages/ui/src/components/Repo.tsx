import { agentByName, branchOf, notifiedOf, type ProgramEvent, type ProgramState } from '@ap/shared';
import { useContext } from 'preact/hooks';
import { Badge, ClockContext, Empty, Icon, InlineText, Tabs, Time, ViewBar } from '../design/index.ts';
import { hueOf, hueStyle } from '../lib/hue.ts';
import { nameOf, useFetch, type View } from '../lib/program.ts';
import { AgentLink, Names } from './bits.tsx';

interface RepoView {
  name: string;
  branches: Array<{ name: string; sha: string; subject: string; author: string; date: string; ahead: number; behind: number }>;
  main: Array<{ sha: string; subject: string; author: string; date: string; parents: string[] }>;
}

type Update = Extract<ProgramEvent, { type: 'repo.updated' }>;
type Branch = RepoView['branches'][number];

/** The project a branch belongs to, from its name: project/<name>, or the stream its author works in. */
function projectOf(s: ProgramState, b: Branch): string | null {
  const m = b.name.match(/^project\/([^/]+)/);
  if (m && s.projects[m[1]!]) return m[1]!;
  return agentByName(s, b.author)?.project ?? null;
}

const KINDS = [
  { key: 'project', label: 'Project branches', note: 'each stream’s working record, merged into main by the lead' },
  { key: 'proposal', label: 'Proposals', note: 'work offered for review' },
  { key: 'other', label: 'Other branches', note: '' },
] as const;
const kindOf = (b: string) => (b.startsWith('project/') ? 'project' : b.startsWith('proposal/') ? 'proposal' : 'other');

export function Repo({ v, repo }: { v: View; repo?: string }) {
  const s = v.state;
  const names = useFetch<string[]>('/api/repos');
  // The program repository first, then the deliverables.
  const repos = [...(names ?? [])].sort((a, b) => Number(b === 'program') - Number(a === 'program'));
  const current = repo ?? repos[0] ?? 'program';
  const updates = v.events.filter((e): e is Update => e.type === 'repo.updated');
  const view = useFetch<RepoView>(names?.length ? `/api/repos/${encodeURIComponent(current)}` : null, updates.length);
  // A recorded run replayed in time reads the repository as it ended, so
  // commits after the replay's position are left out.
  const clock = useContext(ClockContext);
  const main = (view?.main ?? []).filter((c) => clock.live || Date.parse(c.date) <= clock.now);
  const mine = updates.filter((u) => u.data.repo === current);

  const branches = [...(view?.branches ?? [])].filter((b) => b.name !== 'main').sort((a, b) => b.date.localeCompare(a.date));
  // A branch's merge request: the first message that quotes its tip.
  const reportOf = (sha: string) => s.messages.find((m) => m.text.includes(sha.slice(0, 7)));
  const open = branches.filter((b) => b.ahead > 0);
  const merged = branches.filter((b) => b.ahead === 0);

  return (
    <>
    <ViewBar title="Repository" width="wide">
      {repos.length > 1 && (
        <Tabs bar label="Repositories" current={current} href={(n) => `#/repo/${encodeURIComponent(n)}`}
          items={repos.map((n) => ({ key: n, label: <code>{n}</code> }))} />
      )}
    </ViewBar>
    <div class="page page--wide">
      {names && !names.length ? <Empty>No repositories on this machine.</Empty> : <>
        <p class="repo__about">
          {current === 'program'
            ? <><code>program</code> is the program’s memory: whatever it uses to organize its work. Each stream commits to its own branch as it works, and the program lead curates <code>main</code>.</>
            : <><code>{current}</code> is a deliverable. It lives apart from the program repository, which refers to it by SHA.</>}
        </p>

        <div class="repo">
          <section class="repo__main" aria-labelledby="repo-main">
            <div class="section-head"><h2 id="repo-main"><code>main</code></h2><span class="section-head__aside">first-parent history, newest first</span></div>
            {!view ? <p class="loading-rows t-meta">Reading the history…</p> : (
              <ol class="commits" role="list" aria-label="Commits on main">
                {main.map((c) => {
                  const u = mine.find((x) => x.data.after === c.sha && branchOf(x.data.ref) === 'main');
                  const told = u ? notifiedOf(v.events, u) : [];
                  const by = agentByName(s, c.author);
                  return (
                    <li class="commit hued" style={hueStyle(hueOf(s, by?.project))}>
                      <span class="commit__rail" aria-hidden="true" />
                      <div class="commit__body">
                        <p class="commit__subject" data-merge={c.parents.length > 1 || undefined}>
                          <span class="commit__node" aria-hidden="true" data-merge={c.parents.length > 1 || undefined} /><InlineText text={c.subject} />
                        </p>
                        <p class="commit__meta t-meta">
                          <code class="commit__sha" title={c.sha}>{c.sha.slice(0, 7)}</code>
                          <span>{by ? <AgentLink name={c.author} /> : c.author} · <Time ts={c.date} /></span>
                          {u && (
                            <span class="commit__landed">
                              <Icon name="landed" size="sm" />
                              <span>{(u.data.pusher ?? nameOf(s, u.actor)) === c.author ? 'landed' : <>landed by <AgentLink name={u.data.pusher ?? nameOf(s, u.actor)} /></>} · {told.length ? <>told <Names names={told} /></> : 'told no one'}</span>
                            </span>
                          )}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <section class="repo__side" aria-labelledby="repo-branches">
            <div class="section-head">
              <h2 id="repo-branches">Branches</h2>
              {view && <span class="section-head__aside t-num">{open.length} open · {merged.length} merged</span>}
            </div>
            {!view ? <p class="loading-rows t-meta">Reading the branches…</p> : !branches.length ? <Empty>Only <code>main</code> so far.</Empty> : (
              KINDS.map((k) => {
                const these = open.filter((b) => kindOf(b.name) === k.key);
                if (!these.length) return null;
                return (
                  <div class="branch-group">
                    <h3 class="branch-group__head"><span>{k.label}</span>{k.note && <span class="t-meta">{k.note}</span>}</h3>
                    <ul class="branches" role="list">
                      {these.map((b) => {
                        const report = reportOf(b.sha);
                        return (
                          <li class="branch hued" style={hueStyle(hueOf(s, projectOf(s, b)))}>
                            <div class="branch__head">
                              <code class="branch__name t-truncate" title={b.name}>{b.name}</code>
                              <span class="branch__distance t-num" title={`${b.ahead} ahead of main, ${b.behind} behind`}>
                                <span class="branch__ahead">+{b.ahead}</span>{b.behind > 0 && <span class="branch__behind">−{b.behind}</span>}
                              </span>
                            </div>
                            <p class="t-small t-secondary t-truncate" title={b.subject}><InlineText text={b.subject} /></p>
                            <p class="t-meta">
                              {b.author} · <Time ts={b.date} />
                              {report && (report.from === b.author
                                ? <> · reported to <Names names={report.to} /></>
                                : <> · reported by <AgentLink name={report.from} /> to <Names names={report.to} /></>)}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })
            )}
            {merged.length > 0 && (
              <details class="disclosure branch-group branch-group--merged">
                <summary><Icon name="chevronRight" size="sm" />{merged.length} merged into main <Badge tone="success">Merged</Badge></summary>
                <ul class="branches disclosure__body" role="list">
                  {merged.slice(0, 200).map((b) => (
                    <li class="branch branch--merged hued" style={hueStyle(hueOf(s, projectOf(s, b)))}>
                      <code class="branch__name t-truncate" title={b.name}>{b.name}</code>
                      <span class="t-meta"><Time ts={b.date} /></span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>
      </>}
    </div>
    </>
  );
}
