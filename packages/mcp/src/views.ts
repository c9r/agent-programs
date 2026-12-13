// Views the `program` server draws in the conversation of a session's host,
// through MCP Apps (SEP-1865): a tool names a `ui://` resource in its `_meta`,
// the host reads that resource and renders it in a sandboxed frame, and hands
// the frame the tool's result. Claude Code passes both through to its hosts
// (it advertises `mcp_tool_ui_meta_v1` and `mcp_read_resource_v1`), and
// Remote Control is one of them. A host that renders none still gets the
// result as text, so a view never replaces what the model reads.
import { createHash } from "node:crypto";
import type { AgentStatus, TeamStatus, WhoAmI } from "./platform.ts";

/** MCP Apps' media type for a view. */
export const VIEW_MIME = "text/html;profile=mcp-app";
export const STATUS_VIEW_URI = "ui://program/status.html";

export interface Money {
  budget: number;
  spent: number;
  delegated: number;
  headroom?: number;
}

/** One agent as the status view shows it: the shape the daemon's `status` returns. */
export interface StatusAgent {
  name: string;
  role: string;
  project: string | null;
  state: string;
  model: string;
  goal: string | null;
  budget: number;
  spent: number;
  delegated: number;
  reports: string[];
}

export interface StatusProject {
  name: string;
  budget: number;
  approved: boolean;
  purpose: string;
  unallocated: number;
  /** The direct report that leads it, when one is running. */
  lead: string | null;
}

/** What `show_status` returns, as structured content and, the same, as text. */
export interface StatusView {
  view: "status";
  /** When it was read, ISO 8601. */
  at: string;
  agent: Pick<
    WhoAmI,
    "name" | "role" | "project" | "goal" | "model" | "budget"
  >;
  /** The program's money, for the program lead. */
  program?: Money;
  projects?: StatusProject[];
  reports: StatusAgent[];
  /** Deep links into the owner UI, when the platform knows its address. */
  links: { program?: string; org?: string; agents?: Record<string, string> };
}

/**
 * Assembles the status view from what the platform already tells the caller:
 * its `whoami` and its `status`. `owner` is the owner UI's address, if known.
 */
export function statusView(
  me: WhoAmI,
  status: AgentStatus | TeamStatus,
  owner: string | null,
  now = new Date(),
): StatusView {
  // An agent's own status, asked by name, has no team to show.
  const s: TeamStatus = "name" in status ? { reports: [] } : status;
  const reports = s.reports;
  const view: StatusView = {
    view: "status",
    at: now.toISOString(),
    agent: {
      name: me.name,
      role: me.role,
      project: me.project,
      goal: me.goal,
      model: me.model,
      budget: me.budget,
    },
    reports,
    links: {},
  };
  if (s.program) view.program = s.program;
  if (s.projects) {
    view.projects = s.projects.map((p) => ({
      ...p,
      lead:
        reports.find(
          (r) =>
            r.project === p.name &&
            r.role === "project-lead" &&
            r.state !== "stopped" &&
            r.state !== "retired",
        )?.name ??
        reports.find((r) => r.project === p.name)?.name ??
        null,
    }));
  }
  if (owner !== null) {
    const base = owner.replace(/\/+$/, "");
    const agent = (name: string) => `${base}/org/${encodeURIComponent(name)}`;
    view.links = {
      program: `${base}/`,
      org: `${base}/org`,
      agents: Object.fromEntries(
        [
          me.name,
          ...reports.map((r) => r.name),
          ...reports.flatMap((r) => r.reports),
        ].map((n) => [n, agent(n)]),
      ),
    };
  }
  return view;
}

/**
 * The status view's page, refreshing itself through `tool`, the tool that
 * drew it: `show_status` on the `program` server, `program_status` on the
 * owner's connector.
 */
export function statusViewHtml(tool: string): string {
  return STATUS_PAGE.replace(
    "name: 'show_status'",
    `name: ${JSON.stringify(tool)}`,
  );
}

/**
 * The sandbox origin claude.ai gives a custom connector's views: the first 32
 * hex characters of the SHA-256 of the server's URL, under
 * claudemcpcontent.com. A view's resource names it as its `ui.domain`.
 */
export function viewDomain(serverUrl: string): string {
  return `${createHash("sha256").update(serverUrl).digest("hex").slice(0, 32)}.claudemcpcontent.com`;
}

/**
 * The status view's page: self-contained, with no request beyond the host's
 * frame. It speaks MCP Apps' JSON-RPC over postMessage by hand, so it carries
 * no SDK. Its look follows claude.ai's spirit (warm neutrals, one clay accent,
 * quiet type) and takes the host's style variables where the host sends them.
 */
const STATUS_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Program status</title>
<style>
:root {
  color-scheme: light dark;
  --bg: var(--color-background-primary, #faf9f5);
  --card: var(--color-background-secondary, #ffffff);
  --ink: var(--color-text-primary, #141413);
  --ink2: var(--color-text-secondary, #6b6a64);
  --line: var(--color-border-primary, rgba(31, 30, 29, 0.12));
  --track: rgba(31, 30, 29, 0.07);
  --accent: #c96442;
  --accent2: rgba(201, 100, 66, 0.35);
  --ok: #5a8a55;
  --warn: #c08a2e;
  --bad: #b5473a;
  --muted: #a3a19a;
  --sans: var(--font-sans, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif);
  --serif: ui-serif, Georgia, "Times New Roman", serif;
}
:root[data-theme="dark"] {
  --bg: var(--color-background-primary, #262624);
  --card: var(--color-background-secondary, #30302e);
  --ink: var(--color-text-primary, #faf9f5);
  --ink2: var(--color-text-secondary, #a6a39b);
  --line: var(--color-border-primary, rgba(250, 249, 245, 0.12));
  --track: rgba(250, 249, 245, 0.08);
  --accent: #d97757;
  --accent2: rgba(217, 119, 87, 0.4);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: var(--color-background-primary, #262624);
    --card: var(--color-background-secondary, #30302e);
    --ink: var(--color-text-primary, #faf9f5);
    --ink2: var(--color-text-secondary, #a6a39b);
    --line: var(--color-border-primary, rgba(250, 249, 245, 0.12));
    --track: rgba(250, 249, 245, 0.08);
    --accent: #d97757;
    --accent2: rgba(217, 119, 87, 0.4);
  }
}
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.45 var(--sans); -webkit-font-smoothing: antialiased; }
main { padding: 16px 18px 14px; max-width: 720px; }
header { display: flex; align-items: baseline; gap: 12px; }
h1 { font: 500 19px/1.25 var(--serif); margin: 0; letter-spacing: -0.01em; flex: 1; min-width: 0; }
.meta { color: var(--ink2); font-size: 12px; white-space: nowrap; }
button.link { all: unset; cursor: pointer; color: var(--ink2); font-size: 12px; border-bottom: 1px solid var(--line); }
button.link:hover { color: var(--ink); }
button.link[disabled] { opacity: 0.5; cursor: default; }
.who { margin: 6px 0 0; color: var(--ink2); font-size: 13px; }
.who b { color: var(--ink); font-weight: 500; }
.goal { margin: 4px 0 0; font-size: 13px; color: var(--ink); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.money { margin: 14px 0 4px; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; color: var(--ink2); font-variant-numeric: tabular-nums; }
.money b { color: var(--ink); font-weight: 500; }
.bar { height: 6px; border-radius: 3px; background: var(--track); display: flex; overflow: hidden; }
.bar i { display: block; height: 100%; }
.bar .spent { background: var(--accent); }
.bar .delegated { background: var(--accent2); }
h2 { font: 600 11px/1 var(--sans); letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink2); margin: 20px 0 6px; }
ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); overflow: hidden; }
li + li { border-top: 1px solid var(--line); }
.row { display: grid; grid-template-columns: 10px 1fr auto; gap: 2px 10px; align-items: center; padding: 9px 12px; width: 100%; text-align: left; font: inherit; color: inherit; background: none; border: 0; }
button.row { cursor: pointer; }
button.row:hover { background: var(--track); }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
.dot.working { background: var(--accent); box-shadow: 0 0 0 3px var(--accent2); }
.dot.idle { background: var(--ok); }
.dot.starting { background: var(--warn); }
.dot.failed { background: var(--bad); }
.name { font-weight: 500; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name small { font-weight: 400; color: var(--ink2); margin-left: 6px; }
.right { color: var(--ink2); font-size: 12px; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sub { grid-column: 2 / 4; color: var(--ink2); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip { display: inline-block; font-size: 11px; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--line); color: var(--ink2); margin-left: 6px; vertical-align: 1px; font-weight: 400; }
.chip.pending { border-color: var(--warn); color: var(--warn); }
.empty { color: var(--ink2); font-size: 13px; padding: 10px 12px; }
footer { display: flex; gap: 16px; margin-top: 16px; flex-wrap: wrap; }
footer button { all: unset; cursor: pointer; font-size: 13px; color: var(--accent); }
footer button:hover { text-decoration: underline; }
.note { color: var(--ink2); font-size: 12px; margin-top: 10px; }
.note:empty { display: none; }
#loading { color: var(--ink2); padding: 18px; }
</style>
</head>
<body>
<div id="loading">Reading the program…</div>
<main id="view" hidden></main>
<script>
(() => {
  'use strict';
  const PROTOCOL = '2026-01-26';
  let seq = 0;
  const pending = new Map();
  let data = null;
  const post = (msg) => window.parent.postMessage(msg, '*');
  const request = (method, params, ms = 15000) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    post({ jsonrpc: '2.0', id, method, params });
    setTimeout(() => { if (pending.delete(id)) reject(new Error(method + ' timed out')); }, ms);
  });
  const notify = (method, params) => post({ jsonrpc: '2.0', method, params });

  // The data rides in structuredContent; a host that drops it still passes the
  // text, which is the same JSON.
  const fromResult = (r) => {
    if (!r) return null;
    if (r.structuredContent && r.structuredContent.view === 'status') return r.structuredContent;
    for (const c of r.content || []) {
      if (c && c.type === 'text') { try { const j = JSON.parse(c.text); if (j && j.view === 'status') return j; } catch {} }
    }
    return null;
  };

  const applyContext = (ctx) => {
    if (!ctx) return;
    if (ctx.theme === 'dark' || ctx.theme === 'light') document.documentElement.dataset.theme = ctx.theme;
    const vars = ctx.styles && ctx.styles.variables;
    if (vars) for (const [k, v] of Object.entries(vars)) if (k.startsWith('--') && typeof v === 'string') document.documentElement.style.setProperty(k, v);
  };

  const open = (url) => {
    if (!url) return;
    request('ui/open-link', { url }).catch(() => window.open(url, '_blank', 'noopener'));
  };

  const usd = (n) => '$' + (Math.round((n || 0) * 100) / 100).toFixed(2);
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'onclick') e.addEventListener('click', v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
    return e;
  };
  const bar = (total, spent, delegated) => {
    const pct = (n) => total > 0 ? Math.max(0, Math.min(100, (n / total) * 100)) + '%' : '0%';
    return el('div', { class: 'bar', role: 'img', 'aria-label': usd(spent) + ' spent and ' + usd(delegated) + ' delegated of ' + usd(total) },
      el('i', { class: 'spent', style: 'width:' + pct(spent) }), el('i', { class: 'delegated', style: 'width:' + pct(delegated) }));
  };
  const when = (iso) => { try { return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

  let note = null;
  const say = (text) => { if (note) note.textContent = text; };

  const refresh = (btn) => {
    btn.disabled = true;
    say('');
    request('tools/call', { name: 'show_status', arguments: {} })
      .then((r) => { const d = fromResult(r); if (d) render(d); else say('The refresh came back without a status.'); })
      .catch(() => say('Refreshing isn’t available here; ask the lead for a new view.'))
      .finally(() => { btn.disabled = false; });
  };

  const render = (d) => {
    data = d;
    const links = d.links || {};
    const agentLink = (name) => links.agents && links.agents[name];
    const view = document.getElementById('view');
    const money = d.program || { budget: d.agent.budget.total, spent: d.agent.budget.spent, delegated: d.agent.budget.delegated, headroom: d.agent.budget.headroom };
    const total = money.budget;
    const refreshBtn = el('button', { class: 'link', title: 'Read the program again' }, 'Refresh');
    refreshBtn.addEventListener('click', () => refresh(refreshBtn));

    const agentRow = (a) => {
      const url = agentLink(a.name);
      const sub = [a.role, a.project, a.model].filter(Boolean).join(' · ') + (a.reports && a.reports.length ? ' · ' + a.reports.length + (a.reports.length === 1 ? ' report' : ' reports') : '');
      return el('li', null, el(url ? 'button' : 'div', { class: 'row', onclick: url ? () => open(url) : null, title: a.goal || null },
        el('span', { class: 'dot ' + a.state, title: a.state }),
        el('span', { class: 'name' }, a.name, el('small', null, a.state)),
        el('span', { class: 'right' }, usd(a.spent) + ' of ' + usd(a.budget)),
        el('span', { class: 'sub' }, sub)));
    };
    const projectRow = (p) => {
      const lead = p.lead && d.reports.find((r) => r.name === p.lead);
      const url = p.lead && agentLink(p.lead);
      return el('li', null, el(url ? 'button' : 'div', { class: 'row', onclick: url ? () => open(url) : null, title: p.purpose || null },
        el('span', { class: 'dot ' + (lead ? lead.state : 'none'), title: lead ? lead.state : 'no lead running' }),
        el('span', { class: 'name' }, p.name, el('span', { class: 'chip' + (p.approved ? '' : ' pending') }, p.approved ? 'approved' : 'awaiting approval')),
        el('span', { class: 'right' }, usd(p.budget) + (p.unallocated > 0 ? ' · ' + usd(p.unallocated) + ' free' : '')),
        el('span', { class: 'sub' }, (lead ? 'led by ' + lead.name + ' · ' : p.lead ? '' : 'no lead · ') + (p.purpose || ''))));
    };

    const projects = d.projects || null;
    const inProject = new Set((projects || []).map((p) => p.lead).filter(Boolean));
    const others = projects ? d.reports.filter((r) => !inProject.has(r.name)) : d.reports;
    note = el('div', { class: 'note', 'aria-live': 'polite' });

    view.replaceChildren(
      el('header', null, el('h1', null, d.program ? 'The program' : d.agent.name), el('span', { class: 'meta' }, 'as of ' + when(d.at) + ' · '), refreshBtn),
      el('p', { class: 'who' }, el('b', null, d.agent.name), ' · ' + [d.agent.role, d.agent.project, d.agent.model].filter(Boolean).join(' · ')),
      d.agent.goal ? el('p', { class: 'goal', title: d.agent.goal }, d.agent.goal) : null,
      el('div', { class: 'money' },
        el('span', null, el('b', null, usd(money.spent)), ' spent'),
        el('span', null, el('b', null, usd(money.delegated)), ' delegated'),
        money.headroom != null ? el('span', null, el('b', null, usd(money.headroom)), ' free') : null,
        el('span', null, 'of ', el('b', null, usd(total)))),
      bar(total, money.spent, money.delegated),
      projects ? el('h2', null, 'Projects · ' + projects.length) : null,
      projects ? (projects.length ? el('ul', null, projects.map(projectRow)) : el('div', { class: 'empty' }, 'No projects yet.')) : null,
      el('h2', null, (projects ? 'Agents' : 'Reports') + ' · ' + d.reports.length),
      d.reports.length ? el('ul', null, (projects ? [...d.reports.filter((r) => inProject.has(r.name)), ...others] : d.reports).map(agentRow)) : el('div', { class: 'empty' }, 'No agents running under ' + d.agent.name + '.'),
      links.program || links.org ? el('footer', null,
        links.program ? el('button', { onclick: () => open(links.program) }, 'Open the program ↗') : null,
        links.org ? el('button', { onclick: () => open(links.org) }, 'Org chart ↗') : null) : null,
      note);
    document.getElementById('loading').hidden = true;
    view.hidden = false;
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return;
    const m = e.data;
    if (!m || m.jsonrpc !== '2.0') return;
    if (m.id != null && !m.method) {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error) p.reject(m.error); else p.resolve(m.result);
      return;
    }
    switch (m.method) {
      case 'ui/notifications/tool-result': { const d = fromResult(m.params); if (d) render(d); break; }
      case 'ui/notifications/host-context-changed': applyContext(m.params); break;
      case 'ui/resource-teardown': case 'ping': if (m.id != null) post({ jsonrpc: '2.0', id: m.id, result: {} }); break;
      default: if (m.id != null) post({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
    }
  });

  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      const r = document.documentElement.getBoundingClientRect();
      notify('ui/notifications/size-changed', { width: Math.ceil(r.width), height: Math.ceil(r.height) });
    }).observe(document.documentElement);
  }

  request('ui/initialize', {
    protocolVersion: PROTOCOL,
    appInfo: { name: 'program-status', version: '1' },
    appCapabilities: {},
  }).then((r) => {
    applyContext(r && r.hostContext);
    notify('ui/notifications/initialized', {});
  }).catch(() => notify('ui/notifications/initialized', {}));
})();
</script>
</body>
</html>
`;

/** The status view's page as the `program` server serves it. */
export const STATUS_VIEW_HTML = statusViewHtml("show_status");
