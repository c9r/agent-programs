import {
  agentByName,
  branchOf,
  notifiedOf,
  type ProgramEvent,
  type ProgramState,
  type RepoView,
} from "@ap/shared";
import {
  Badge,
  Cluster,
  Columns,
  Disclosure,
  Empty,
  Icon,
  InlineText,
  List,
  ListRow,
  Name,
  Page,
  PartHead,
  Rail,
  RailItem,
  Section,
  Sha,
  Stack,
  Tabs,
  Time,
  ViewBar,
} from "../design/index.ts";
import { hueOf } from "../lib/hue.ts";
import { nameOf, type View } from "../lib/program.ts";
import { AgentLink, Names, Provide } from "./bits.tsx";

type Update = Extract<ProgramEvent, { type: "repo.updated" }>;
type Branch = RepoView["branches"][number];

/** The project a branch belongs to, from its name: project/<name>, or the stream its author works in. */
function projectOf(s: ProgramState, b: Branch): string | null {
  const m = b.name.match(/^project\/([^/]+)/);
  if (m && s.projects[m[1]!]) return m[1]!;
  return agentByName(s, b.author)?.project ?? null;
}

const KINDS = [
  {
    key: "project",
    label: "Project branches",
    note: "each stream’s working record, merged into main by the lead",
  },
  { key: "proposal", label: "Proposals", note: "work offered for review" },
  { key: "other", label: "Other branches", note: "" },
] as const;
const kindOf = (b: string) =>
  b.startsWith("project/")
    ? "project"
    : b.startsWith("proposal/")
      ? "proposal"
      : "other";

/** The program repository first, then the deliverables. */
export function orderRepos(names: string[]): string[] {
  return [...names].sort(
    (a, b) => Number(b === "program") - Number(a === "program"),
  );
}

export function Repo({
  v,
  repos,
  current,
  view,
}: {
  v: View;
  repos: string[];
  current: string;
  view: RepoView | null;
}) {
  return (
    <Provide v={v}>
      <RepoBody v={v} repos={repos} current={current} view={view} />
    </Provide>
  );
}

function RepoBody({
  v,
  repos,
  current,
  view,
}: {
  v: View;
  repos: string[];
  current: string;
  view: RepoView | null;
}) {
  const s = v.state;
  const updates = v.events.filter(
    (e): e is Update => e.type === "repo.updated",
  );
  const main = view?.main ?? [];
  const mine = updates.filter((u) => u.data.repo === current);

  const branches = [...(view?.branches ?? [])]
    .filter((b) => b.name !== "main")
    .sort((a, b) => b.date.localeCompare(a.date));
  // A branch's merge request: the first message that quotes its tip.
  const reportOf = (sha: string) =>
    s.messages.find((m) => m.text.includes(sha.slice(0, 7)));
  const open = branches.filter((b) => b.ahead > 0);
  const merged = branches.filter((b) => b.ahead === 0);

  return (
    <>
      <ViewBar title="Repository" width="wide">
        {repos.length > 1 && (
          <Tabs
            bar
            label="Repositories"
            current={current}
            href={(n) => `/repo/${encodeURIComponent(n)}`}
            items={repos.map((n) => ({ key: n, label: <code>{n}</code> }))}
          />
        )}
      </ViewBar>
      <Page wide>
        {!repos.length ? (
          <Empty>No repositories on this machine.</Empty>
        ) : (
          <Stack gap="6">
            <p class="measure t-secondary">
              {current === "program" ? (
                <>
                  <code>program</code> is the program’s memory: whatever it uses
                  to organize its work. Each stream commits to its own branch as
                  it works, and the program lead curates <code>main</code>.
                </>
              ) : (
                <>
                  <code>{current}</code> is a deliverable. It lives apart from
                  the program repository, which refers to it by SHA.
                </>
              )}
            </p>

            <Columns split="main">
              <Section
                id="repo-main"
                title={<code>main</code>}
                aside="first-parent history, newest first"
              >
                {!view ? (
                  <Empty>
                    No repository named <code>{current}</code> on this machine.
                  </Empty>
                ) : (
                  <Rail label="Commits on main">
                    {main.map((c) => {
                      const u = mine.find(
                        (x) =>
                          x.data.after === c.sha &&
                          branchOf(x.data.ref) === "main",
                      );
                      const told = u ? notifiedOf(v.events, u) : [];
                      const by = agentByName(s, c.author);
                      const lander = u
                        ? (u.data.pusher ?? nameOf(s, u.actor))
                        : null;
                      return (
                        <RailItem
                          hue={hueOf(s, by?.project)}
                          merge={c.parents.length > 1}
                          head={<InlineText text={c.subject} />}
                        >
                          <Cluster
                            as="p"
                            gap="3"
                            rowGap="1"
                            wrap
                            class="t-meta"
                          >
                            <Sha sha={c.sha} />
                            <span>
                              {by ? <AgentLink name={c.author} /> : c.author} ·{" "}
                              <Time ts={c.date} />
                            </span>
                            {u && (
                              <Cluster
                                inline
                                gap="1"
                                align="center"
                                class="t-secondary"
                              >
                                <span class="t-success">
                                  <Icon name="landed" size="sm" />
                                </span>
                                <span>
                                  {lander === c.author ? (
                                    "landed"
                                  ) : (
                                    <>
                                      landed by <AgentLink name={lander!} />
                                    </>
                                  )}{" "}
                                  ·{" "}
                                  {told.length ? (
                                    <>
                                      told <Names names={told} />
                                    </>
                                  ) : (
                                    "told no one"
                                  )}
                                </span>
                              </Cluster>
                            )}
                          </Cluster>
                        </RailItem>
                      );
                    })}
                  </Rail>
                )}
              </Section>

              <Section
                id="repo-branches"
                title="Branches"
                aside={
                  view && (
                    <span class="t-num">
                      {open.length} open · {merged.length} merged
                    </span>
                  )
                }
              >
                {!view ? null : !branches.length ? (
                  <Empty>
                    Only <code>main</code> so far.
                  </Empty>
                ) : (
                  KINDS.map((k) => {
                    const these = open.filter((b) => kindOf(b.name) === k.key);
                    if (!these.length) return null;
                    return (
                      <Stack gap="1" class="repo__group">
                        <PartHead
                          below
                          title={k.label}
                          aside={k.note || undefined}
                        />
                        <List density="compact">
                          {these.map((b) => {
                            const report = reportOf(b.sha);
                            return (
                              <ListRow hue={hueOf(s, projectOf(s, b))}>
                                <Stack gap="0-5">
                                  <Cluster gap="3" justify="between">
                                    <Name
                                      mono
                                      truncate
                                      hue={hueOf(s, projectOf(s, b))}
                                      title={b.name}
                                    >
                                      {b.name}
                                    </Name>
                                    <Cluster
                                      inline
                                      gap="1-5"
                                      class="u-none t-small t-num"
                                      title={`${b.ahead} ahead of main, ${b.behind} behind`}
                                    >
                                      <span class="t-success">+{b.ahead}</span>
                                      {b.behind > 0 && (
                                        <span class="t-tertiary">
                                          −{b.behind}
                                        </span>
                                      )}
                                    </Cluster>
                                  </Cluster>
                                  <p
                                    class="t-small t-secondary t-truncate"
                                    title={b.subject}
                                  >
                                    <InlineText text={b.subject} />
                                  </p>
                                  <p class="t-meta">
                                    {b.author} · <Time ts={b.date} />
                                    {report &&
                                      (report.from === b.author ? (
                                        <>
                                          {" "}
                                          · reported to{" "}
                                          <Names names={report.to} />
                                        </>
                                      ) : (
                                        <>
                                          {" "}
                                          · reported by{" "}
                                          <AgentLink
                                            name={report.from}
                                          /> to{" "}
                                          <Names names={report.to} />
                                        </>
                                      ))}
                                  </p>
                                </Stack>
                              </ListRow>
                            );
                          })}
                        </List>
                      </Stack>
                    );
                  })
                )}
                {merged.length > 0 && (
                  <Disclosure
                    class="repo__merged"
                    summary={
                      <>
                        {merged.length} merged into main{" "}
                        <Badge tone="success">Merged</Badge>
                      </>
                    }
                  >
                    <List density="tight">
                      {merged.slice(0, 200).map((b) => (
                        <ListRow hue={hueOf(s, projectOf(s, b))}>
                          <Cluster gap="3" justify="between">
                            <code class="git-ref t-truncate" title={b.name}>
                              {b.name}
                            </code>
                            <span class="u-none t-meta">
                              <Time ts={b.date} />
                            </span>
                          </Cluster>
                        </ListRow>
                      ))}
                    </List>
                  </Disclosure>
                )}
              </Section>
            </Columns>
          </Stack>
        )}
      </Page>
    </>
  );
}
