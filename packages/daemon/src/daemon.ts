import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import {
  LIVE, agentByName, costOf, headroom, programLead, projectRemainder, reportsOf,
  type Agent, type AgentId, type Backend, type Settings, type Usage,
} from '@ap/shared';
import { Refusal, type InboxReply, type Platform, type SpawnArgs, type WhoAmI } from '@ap/mcp';
import type { Reporter, SessionBackend } from './backend.ts';
import type { Store } from './store.ts';

const GUIDES = new URL('../guides/', import.meta.url);

export interface LeadArgs {
  name: string;
  brief: string;
  goal: string;
  model?: string;
}

function id(prefix: string): string {
  return prefix + randomBytes(6).toString('hex');
}

function money(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * The platform stand-in. It enforces the hard limits (depth, concurrency,
 * budget, project approval, credentials) and records everything it does in the
 * event log. It makes no other decision: what agents do with the tools is their
 * judgment.
 */
export class Daemon implements Platform {
  /** Agents to stop when their current turn ends, because their budget is spent. */
  private readonly stopAtIdle = new Set<AgentId>();
  /** Agents with a `wait` call open, and how to end each one. */
  private readonly waiting = new Set<AgentId>();
  private readonly waiters = new Map<AgentId, () => void>();
  /**
   * When each agent last reached the platform. Its program-mod polls every few
   * seconds, so a live session that has gone quiet has lost its connection.
   */
  private readonly contact = new Map<AgentId, number>();
  private readonly reviving = new Set<AgentId>();
  /** Messages the mod has taken that haven't entered the session yet, with when they were taken. */
  private readonly handed = new Map<AgentId, Map<string, number>>();

  readonly store: Store;
  private readonly backends: Partial<Record<Backend, SessionBackend>>;
  /** Every session runs on this backend, whatever it asks for: how scripted runs stand in for models. */
  private readonly forceBackend: Backend | undefined;

  constructor(store: Store, backends: Partial<Record<Backend, SessionBackend>>, forceBackend?: Backend) {
    this.store = store;
    this.backends = backends;
    this.forceBackend = forceBackend;
  }

  get state() { return this.store.state; }

  private settings(): Settings {
    const s = this.state.settings;
    if (!s) throw new Refusal('The program has not been created.');
    return s;
  }

  private agent(id: AgentId): Agent {
    const a = this.state.agents[id];
    if (!a) throw new Refusal(`Unknown agent ${id}.`);
    return a;
  }

  /** A direct report of caller, by name, or a refusal naming why not. */
  private report(caller: Agent, name: string, request: string): Agent {
    const a = agentByName(this.state, name);
    if (!a || a.supervisor !== caller.id) {
      this.store.append(caller.id, { type: 'gate.refused', data: { request, limit: 'authority', detail: `${name} is not a direct report of ${caller.name}` } });
      throw new Refusal(`${name} is not one of your direct reports.`);
    }
    return a;
  }

  private refuse(caller: AgentId | 'owner', request: string, limit: 'depth' | 'concurrency' | 'budget' | 'project' | 'authority' | 'name', detail: string): never {
    this.store.append(caller, { type: 'gate.refused', data: { request, limit, detail } });
    throw new Refusal(`Refused (${limit}): ${detail}`);
  }

  /**
   * The cloud agent a request comes from, by the id its session sees for
   * itself. Inside the container that id reads `cse_<x>`; `claude --cloud`
   * printed `session_<x>` for the same session, so they're matched on `<x>`. A
   * stopped agent still resolves, so its program-mod can learn it may not call
   * the model.
   */
  agentForCloudSession(remoteId: string): AgentId | undefined {
    const key = remoteId.slice(remoteId.indexOf('_') + 1);
    if (key.length < 16) return undefined;
    const a = Object.values(this.state.agents).find((x) => x.backend === 'cloud' && x.sessionId && x.sessionId.slice(x.sessionId.indexOf('_') + 1) === key);
    return a?.id;
  }

  /** Records that an agent reached the platform. */
  touch(agent: AgentId): void {
    this.contact.set(agent, Date.now());
  }

  /**
   * Restarts any live session that has not reached the platform for `quietMs`
   * and whose backend can revive it, and tells the agent what happened. An
   * agent never heard from counts from when the daemon started watching.
   */
  async reviveQuiet(quietMs: number, since: number): Promise<void> {
    for (const a of Object.values(this.state.agents)) {
      if (!LIVE.has(a.state) || a.state === 'starting' || this.reviving.has(a.id)) continue;
      const backend = this.backends[this.forceBackend ?? a.backend];
      if (!backend?.revive) continue;
      if (Date.now() - (this.contact.get(a.id) ?? since) < quietMs) continue;
      this.reviving.add(a.id);
      try {
        const token = this.store.tokenFor(a.id) ?? this.store.mintToken(a.id);
        await backend.revive({ agent: a, token, resume: true });
        this.contact.set(a.id, Date.now());
        this.store.append('daemon', { type: 'message.sent', data: { id: id('m_'), to: [a.name], text: 'Your session had lost its connection to the platform, so the platform restarted it with its memory. Messages sent to you meanwhile follow. Carry on toward your goal.' } });
      } catch (err) {
        console.error(`reviving ${a.name} failed`, err);
      } finally {
        this.reviving.delete(a.id);
      }
    }
  }

  private backendFor(kind: Backend): SessionBackend {
    const b = this.backends[this.forceBackend ?? kind];
    if (!b) throw new Refusal(`The ${kind} backend isn't available in this daemon.`);
    return b;
  }

  private liveCount(cloud: boolean): number {
    return Object.values(this.state.agents).filter((a) => LIVE.has(a.state) && (a.backend === 'cloud') === cloud).length;
  }

  // ---- The owner's operations, reached only through the owner API. ----

  createProgram(settings: Settings): void {
    if (this.state.settings) throw new Refusal('The program already exists.');
    this.store.append('owner', { type: 'program.created', data: { settings } });
  }

  changeSettings(patch: Partial<Settings>): void {
    this.store.append('owner', { type: 'settings.changed', data: { settings: { ...this.settings(), ...patch } } });
  }

  /** Starts the program lead, the one agent the owner starts. */
  async startLead(args: LeadArgs): Promise<Agent> {
    const settings = this.settings();
    if (programLead(this.state) && LIVE.has(programLead(this.state)!.state)) throw new Refusal('The program lead is already running.');
    if (agentByName(this.state, args.name)) this.refuse('owner', `start lead ${args.name}`, 'name', `the name ${args.name} is taken`);
    if (this.liveCount(false) >= settings.maxLocal) this.refuse('owner', `start lead ${args.name}`, 'concurrency', `${settings.maxLocal} local sessions are live`);
    const agent: Agent = {
      id: id('ag_'), name: args.name, role: 'program-lead', project: null, supervisor: 'owner', depth: 0,
      backend: 'lead', sessionId: null, url: null, model: args.model ?? 'opus', brief: args.brief, goal: null,
      state: 'starting', budget: settings.budget, spent: 0, delegated: 0, createdAt: new Date().toISOString(),
    };
    this.store.append('owner', { type: 'agent.spawned', data: { agent } });
    this.store.append('owner', { type: 'goal.set', data: { id: agent.id, condition: args.goal, item: id('g_') } });
    await this.launch(agent, false);
    return this.agent(agent.id);
  }

  /** The owner's words to the program lead, delivered into its session as typed. */
  say(text: string): void {
    const lead = programLead(this.state);
    if (!lead || !LIVE.has(lead.state)) throw new Refusal('The program lead is not running.');
    this.store.append('owner', { type: 'message.sent', data: { id: id('m_'), to: [lead.name], text, asUser: true } });
  }

  /** The owner steers: a new goal for the program lead. */
  steer(condition: string): void {
    const lead = programLead(this.state);
    if (!lead || !LIVE.has(lead.state)) throw new Refusal('The program lead is not running.');
    this.store.append('owner', { type: 'goal.set', data: { id: lead.id, condition, item: id('g_') } });
  }

  approveProject(name: string, budget?: number): void {
    const p = this.state.projects[name];
    if (!p) throw new Refusal(`No project named ${name}.`);
    if (p.approvedAt) throw new Refusal(`${name} is already approved.`);
    this.store.append('owner', { type: 'project.approved', data: { name, budget: budget ?? p.budget } });
  }

  /** Stops every live session, leaves to roots last. */
  async stopAll(reason: string): Promise<void> {
    const live = Object.values(this.state.agents).filter((a) => LIVE.has(a.state)).sort((a, b) => b.depth - a.depth);
    for (const a of live) await this.end(a, 'daemon', reason);
  }

  /** Resumes the sessions that were live when the daemon last stopped. */
  async resumeAll(): Promise<void> {
    const live = Object.values(this.state.agents).filter((a) => LIVE.has(a.state)).sort((a, b) => a.depth - b.depth);
    for (const a of live) {
      try {
        await this.launch(a, a.sessionId !== null);
        // A resumed session sits idle until its mod delivers something, and
        // whatever it was doing ended with the old daemon. So the platform says
        // what happened, and the agent carries on toward its goal.
        if (a.sessionId !== null) {
          this.setState(a.id, 'idle');
          this.store.append('daemon', { type: 'message.sent', data: { id: id('m_'), to: [a.name], text: 'The platform restarted. Your session resumed with its memory, but a tool call in flight may have failed. Carry on toward your goal.' } });
        }
      } catch (err) {
        this.store.append('daemon', { type: 'agent.state', data: { id: a.id, state: 'failed', reason: `resume failed: ${String(err)}` } });
      }
    }
  }

  // ---- What backends tell the daemon. ----

  private session(agentId: AgentId, sessionId: string, url: string | null): void {
    const a = this.state.agents[agentId];
    if (a && (a.sessionId !== sessionId || a.url !== url)) {
      this.store.append('daemon', { type: 'agent.session', data: { id: agentId, sessionId, url } });
    }
  }

  setState(agentId: AgentId, state: 'working' | 'waiting' | 'idle' | 'failed', reason?: string): void {
    const a = this.state.agents[agentId];
    if (!a || !LIVE.has(a.state) || a.state === state) return;
    this.store.append('daemon', { type: 'agent.state', data: { id: agentId, state, ...(reason ? { reason } : {}) } });
    if (state === 'idle' && this.stopAtIdle.has(agentId)) {
      this.stopAtIdle.delete(agentId);
      const given = a.budget;
      void this.end(a, 'daemon', 'its budget is spent').then(() => this.tellSupervisor(a, `${a.name} was stopped: it spent $${money(a.spent)} of its $${money(given)}. Its work so far is in its clones and transcript.`));
    }
  }

  private ended(agentId: AgentId, reason: string): void {
    const a = this.state.agents[agentId];
    if (a && LIVE.has(a.state)) {
      this.store.append('daemon', { type: 'agent.state', data: { id: agentId, state: 'failed', reason } });
      this.tellSupervisor(a, `${a.name} failed: ${reason}. Stop it to return its budget, or start another.`);
    }
  }

  /**
   * When the platform itself ends a session, the supervisor hears it from the
   * platform: nothing else would tell it, and a lead waiting on that report's
   * result would otherwise wait for good.
   */
  private tellSupervisor(a: Agent, text: string): void {
    const sup = a.supervisor === 'owner' ? null : this.state.agents[a.supervisor];
    const to = sup && LIVE.has(sup.state) ? sup.name : 'owner';
    this.store.append('daemon', { type: 'message.sent', data: { id: id('m_'), to: [to], text } });
  }

  /** What backends report through. (Reporter's `state` would collide with the `state` getter.) */
  readonly reporter: Reporter = {
    session: (i, s, u) => this.session(i, s, u),
    state: (i, s, r) => { if (s === 'working' || s === 'waiting' || s === 'idle' || s === 'failed') this.setState(i, s, r); },
    ended: (i, r) => this.ended(i, r),
  };

  // ---- Platform: the `program` MCP server's tools. ----

  /**
   * Refuses anything but standing down to an agent that isn't live. A stopped
   * session can still be running, in the cloud above all, and every tool but
   * whoami, guide, inbox and meter comes through here.
   */
  private live(caller: AgentId): Agent {
    const a = this.agent(caller);
    if (!LIVE.has(a.state)) throw new Refusal(`You are ${a.state}: the platform no longer acts for you.`);
    return a;
  }

  whoami(caller: AgentId): WhoAmI {
    const a = this.agent(caller);
    const sup = a.supervisor === 'owner' ? 'owner' : this.state.agents[a.supervisor]?.name ?? a.supervisor;
    const answer: WhoAmI = {
      name: a.name, role: a.role, project: a.project, supervisor: sup, goal: a.goal, model: a.model,
      budget: { total: money(a.budget), spent: money(a.spent), delegated: money(a.delegated), headroom: money(headroom(a)) },
      reports: reportsOf(this.state, a.id).map((r) => ({ name: r.name, role: r.role, state: r.state, project: r.project })),
    };
    this.store.append(caller, { type: 'whoami', data: { id: caller, answer } });
    return answer;
  }

  async spawn(caller: AgentId, args: SpawnArgs): Promise<string> {
    this.live(caller);
    const parent = this.agent(caller);
    const settings = this.settings();
    const request = `spawn ${args.name}`;
    if (agentByName(this.state, args.name) || args.name === 'owner') this.refuse(caller, request, 'name', `the name ${args.name} is taken`);
    const depth = parent.depth + 1;
    if (depth > settings.maxDepth) this.refuse(caller, request, 'depth', `${args.name} would sit at depth ${depth}; the program's limit is ${settings.maxDepth}`);

    const backend: Backend = args.backend ?? 'local';
    if (backend !== 'local' && backend !== 'cloud') throw new Refusal(`Unknown backend ${backend}.`);
    const cloud = backend === 'cloud';
    const limit = cloud ? settings.maxCloud : settings.maxLocal;
    if (this.liveCount(cloud) >= limit) this.refuse(caller, request, 'concurrency', `${limit} ${backend} sessions are live, the program's limit`);

    let role: Agent['role'] = 'worker';
    let project = parent.project;
    let budget: number;
    if (args.project !== undefined) {
      if (parent.role !== 'program-lead') this.refuse(caller, request, 'authority', 'only the program lead starts project leads');
      const p = this.state.projects[args.project];
      if (!p) this.refuse(caller, request, 'project', `there is no project named ${args.project}; propose it with the project tool`);
      if (!p.approvedAt) this.refuse(caller, request, 'project', `the owner hasn't approved ${args.project} yet`);
      const running = Object.values(this.state.agents).find((a) => a.role === 'project-lead' && a.project === p.name && LIVE.has(a.state));
      if (running) this.refuse(caller, request, 'project', `${p.name} already has a live lead, ${running.name}`);
      role = 'project-lead';
      project = p.name;
      budget = projectRemainder(this.state, p.name);
      if (budget <= 0) this.refuse(caller, request, 'budget', `${p.name} has no budget left; fund it first`);
    } else {
      if (args.budget === undefined) throw new Refusal('Give the new agent a budget from your headroom.');
      budget = args.budget;
      // Giving away all of it would leave nothing for the parent's own turns.
      if (budget >= headroom(parent)) this.refuse(caller, request, 'budget', `${money(budget)} would leave you none of your headroom of ${money(headroom(parent))}`);
    }

    const agent: Agent = {
      id: id('ag_'), name: args.name, role, project, supervisor: parent.id, depth, backend,
      sessionId: null, url: null, model: args.model ?? settings.defaultModel, brief: args.brief, goal: null,
      state: 'starting', budget, spent: 0, delegated: 0, createdAt: new Date().toISOString(),
    };
    this.store.append(caller, { type: 'agent.spawned', data: { agent } });
    this.store.append(caller, { type: 'goal.set', data: { id: agent.id, condition: args.goal, item: id('g_') } });
    await this.launch(agent, false);
    return `Started ${args.name} (${role}, ${agent.model}, budget ${money(budget)}). It will message you; you can message it with send.`;
  }

  private async launch(agent: Agent, resume: boolean): Promise<void> {
    const token = this.store.tokenFor(agent.id) ?? this.store.mintToken(agent.id);
    try {
      await this.backendFor(agent.backend).start({ agent: this.agent(agent.id), token, resume });
    } catch (err) {
      this.store.append('daemon', { type: 'agent.state', data: { id: agent.id, state: 'failed', reason: `start failed: ${err instanceof Error ? err.message : String(err)}` } });
      throw err instanceof Refusal ? err : new Refusal(`${agent.name} failed to start: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  goal(caller: AgentId, name: string | undefined, condition: string): string {
    this.live(caller);
    const self = this.agent(caller);
    const target = name === undefined || name === self.name ? self : this.report(self, name, `goal ${name}`);
    if (!LIVE.has(target.state)) throw new Refusal(`${target.name} is ${target.state}.`);
    this.store.append(caller, { type: 'goal.set', data: { id: target.id, condition, item: id('g_') } });
    return target === self ? 'Your goal is set.' : `${target.name}'s goal is set; its session takes it up next.`;
  }

  status(caller: AgentId, name?: string): unknown {
    this.live(caller);
    const self = this.agent(caller);
    const view = (a: Agent) => ({
      name: a.name, role: a.role, project: a.project, state: a.state, model: a.model, goal: a.goal,
      budget: money(a.budget), spent: money(a.spent), delegated: money(a.delegated),
      reports: reportsOf(this.state, a.id).map((r) => r.name),
    });
    if (name !== undefined) return view(this.report(self, name, `status ${name}`));
    const out: Record<string, unknown> = { reports: reportsOf(this.state, self.id).map(view) };
    if (self.role === 'program-lead') {
      out.program = { budget: money(self.budget), spent: money(self.spent), delegated: money(self.delegated), headroom: money(headroom(self)) };
      out.projects = Object.values(this.state.projects).map((p) => ({
        name: p.name, budget: money(p.budget), approved: p.approvedAt !== null, purpose: p.purpose,
        unallocated: money(projectRemainder(this.state, p.name)),
      }));
    }
    return out;
  }

  async stop(caller: AgentId, name: string): Promise<string> {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `stop ${name}`);
    // A failed agent can be stopped too, which returns its unspent budget.
    if (a.state === 'stopped' || a.state === 'retired') return `${name} is already ${a.state}.`;
    await this.end(a, caller, `stopped by ${self.name}`);
    return `Stopped ${name}.`;
  }

  async retire(caller: AgentId, name: string, successor?: string): Promise<string> {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `retire ${name}`);
    const to = successor === undefined ? self : this.report(self, successor, `retire ${name} to ${successor}`);
    if (to.id === a.id) throw new Refusal('An agent cannot succeed itself.');
    await this.end(a, caller, `retired by ${self.name}`, to);
    return `Retired ${name}; its reports now report to ${to.name}.`;
  }

  /** Ends a session and hands the agent's reports to `to`, its supervisor by default. */
  private async end(a: Agent, actor: AgentId | 'daemon' | 'owner', reason: string, to?: Agent): Promise<void> {
    if (LIVE.has(a.state)) {
      try {
        await this.backends[this.forceBackend ?? a.backend]?.stop(a);
      } catch (err) {
        console.error(`stopping ${a.name} failed`, err);
      }
    }
    if (to) this.store.append(actor, { type: 'agent.retired', data: { id: a.id, successor: to.id } });
    else this.store.append(actor, { type: 'agent.stopped', data: { id: a.id, reason } });
    const heir: AgentId | 'owner' = to?.id ?? a.supervisor;
    for (const r of reportsOf(this.state, a.id)) {
      if (!LIVE.has(r.state)) continue;
      this.store.append(actor, { type: 'agent.reassigned', data: { id: r.id, from: a.id, to: heir } });
    }
  }

  fund(caller: AgentId, name: string, amount: number): string {
    this.live(caller);
    const self = this.agent(caller);
    const a = this.report(self, name, `fund ${name}`);
    if (!LIVE.has(a.state)) throw new Refusal(`${name} is ${a.state}, and a session can't be restarted; start another agent instead.`);
    if (amount >= headroom(self)) this.refuse(caller, `fund ${name} ${amount}`, 'budget', `${money(amount)} would leave you none of your headroom of ${money(headroom(self))}`);
    this.store.append(caller, { type: 'budget.funded', data: { id: a.id, amount } });
    // Funded past what it spent, it is no longer due to stop.
    if (headroom(this.agent(a.id)) > 0) this.stopAtIdle.delete(a.id);
    return `${name} now has a budget of ${money(this.agent(a.id).budget)}.`;
  }

  send(caller: AgentId, to: string[], text: string): string {
    this.live(caller);
    const self = this.agent(caller);
    const unknown = to.filter((n) => n !== 'owner' && !agentByName(this.state, n));
    if (unknown.length) throw new Refusal(`No agent named ${unknown.join(', ')}.`);
    const notLive = to.filter((n) => n !== 'owner' && !LIVE.has(agentByName(this.state, n)!.state));
    this.store.append(self.id, { type: 'message.sent', data: { id: id('m_'), to, text } });
    return notLive.length ? `Sent, but ${notLive.join(', ')} ${notLive.length > 1 ? 'are' : 'is'} not running and won't receive it.` : 'Sent.';
  }

  project(caller: AgentId, name: string, budget: number, purpose: string): string {
    this.live(caller);
    const self = this.agent(caller);
    if (self.role !== 'program-lead') this.refuse(caller, `project ${name}`, 'authority', 'only the program lead proposes projects');
    if (this.state.projects[name]) this.refuse(caller, `project ${name}`, 'name', `a project named ${name} exists`);
    if (budget >= headroom(self)) this.refuse(caller, `project ${name}`, 'budget', `${money(budget)} would leave the program none of its headroom of ${money(headroom(self))}`);
    this.store.append(caller, {
      type: 'project.created',
      data: { project: { name, budget, purpose, createdBy: caller, createdAt: new Date().toISOString(), approvedAt: null } },
    });
    return `Proposed ${name}. The owner approves it out of band; spawn its lead once status shows it approved.`;
  }

  /**
   * Holds the caller's turn open until a message or goal arrives, and returns
   * the messages themselves. While a wait is open, `inbox` leaves messages for
   * it, so each reaches the session once: as the tool's result here, or from
   * the mod. Goals always go to the mod, which runs them as /goal.
   */
  async wait(caller: AgentId, seconds = 240, signal?: AbortSignal): Promise<string> {
    this.live(caller);
    const self = this.agent(caller);
    const ready = this.takeMessages(caller);
    if (ready) return ready;
    // A message the mod is putting into the session enters after this call;
    // don't hold it up.
    const arriving = [...(this.handed.get(caller)?.values() ?? [])].some((t) => Date.now() - t < 60_000);
    if (arriving) return 'A message is arriving now; it follows.';
    if (seconds <= 0) return 'Nothing is waiting for you.';
    // Claude Code abandons an MCP call that answers nothing for 300 s, and an
    // interactive session (the program lead's, and a cloud agent's) moves one
    // past 120 s to the background, where its answer no longer reaches the turn
    // (E17). So a wait answers within those limits.
    const limit = self.backend === 'local' ? 240 : 110;
    const ms = Math.min(seconds, limit) * 1000;
    // Only the newest wait takes messages: an older one, abandoned or
    // backgrounded, ends now.
    this.waiters.get(caller)?.();
    const started = Date.now();
    this.waiting.add(caller);
    this.setState(caller, 'waiting');
    let superseded = false;
    let gone = false;
    const goal = await new Promise<string | null>((resolve) => {
      const done = (why: string | null) => { off(); clearTimeout(timer); signal?.removeEventListener('abort', leave); if (this.waiters.get(caller) === cancel) this.waiters.delete(caller); resolve(why); };
      // The caller went away: the messages stay queued for its next wait or its
      // mod.
      const leave = () => { gone = true; done(null); };
      if (signal?.aborted) { gone = true; resolve(null); return; }
      signal?.addEventListener('abort', leave);
      const cancel = () => { superseded = true; done(null); };
      this.waiters.set(caller, cancel);
      const timer = setTimeout(() => done(null), ms);
      const off = this.store.subscribe((e) => {
        if (e.type === 'message.sent' && e.data.to.includes(self.name)) done(null);
        else if (e.type === 'goal.set' && e.data.id === caller) done(e.data.condition);
        else if ((e.type === 'agent.stopped' || e.type === 'agent.retired') && e.data.id === caller) done(null);
      });
    });
    if (superseded) return 'A newer wait replaced this one.';
    if (gone) {
      this.waiting.delete(caller);
      if (LIVE.has(this.agent(caller).state)) this.setState(caller, 'working');
      return 'The wait was cancelled.';
    }
    // Take what arrived once the event that woke us has been fully applied.
    await new Promise((r) => setImmediate(r));
    this.waiting.delete(caller);
    if (LIVE.has(this.agent(caller).state)) this.setState(caller, 'working');
    const messages = this.takeMessages(caller);
    const parts = [goal !== null ? `Your goal is now: ${goal}` : '', messages].filter(Boolean);
    return parts.length ? parts.join('\n\n---\n\n') : `Nothing arrived in ${Math.round((Date.now() - started) / 1000)} s. Call wait again to keep waiting.`;
  }

  /** Takes the caller's queued messages, leaving its goals, and renders them as the session would read them. */
  private takeMessages(caller: AgentId): string {
    const items = (this.state.inbox[caller] ?? []).filter((i) => i.kind === 'message');
    if (!items.length) return '';
    this.store.append('daemon', { type: 'inbox.delivered', data: { to: caller, items: items.map((i) => i.id) } });
    return items.map((i) => `Message from ${i.from}:\n\n${i.kind === 'message' ? i.text : ''}`).join('\n\n---\n\n');
  }

  inbox(caller: AgentId): InboxReply {
    const a = this.agent(caller);
    // An open wait takes the messages; the mod still sets goals.
    const items = (this.state.inbox[caller] ?? []).filter((i) => !this.waiting.has(caller) || i.kind === 'goal');
    if (items.length) this.store.append('daemon', { type: 'inbox.delivered', data: { to: caller, items: items.map((i) => i.id) } });
    const handed = this.handed.get(caller) ?? new Map<string, number>();
    for (const i of items) if (i.kind === 'message') handed.set(i.id, Date.now());
    this.handed.set(caller, handed);
    // A session the platform has stopped answers without the model: a cloud
    // session can't be ended from here.
    return { items, exhausted: !LIVE.has(a.state) || (headroom(a) <= 0 && a.spent > 0) };
  }

  /**
   * The program's own instructions, its `CLAUDE.md` on the program repository's
   * `main`, for sessions that load nothing from their clone.
   */
  programContext: () => string | null = () => null;

  guide(caller: AgentId): string {
    const a = this.agent(caller);
    const role = readFileSync(new URL(`${a.role}.md`, GUIDES), 'utf8');
    // A cloud session reads the program's CLAUDE.md from its clone; any other
    // loads no settings from its clone, where agents could put hooks, so it
    // gets the program's instructions here, as they stand on main.
    const program = a.backend === 'cloud' ? null : this.programContext();
    return program ? `${role}\n\n# The program's instructions (CLAUDE.md on main of the program repository)\n\n${program}` : role;
  }

  meter(caller: AgentId, report: { usage?: Usage; state?: 'working' | 'idle'; entered?: string[] }): void {
    const a = this.agent(caller);
    for (const id of report.entered ?? []) this.handed.get(caller)?.delete(id);
    if (report.usage) {
      const counts = [report.usage.input_tokens, report.usage.output_tokens, report.usage.cache_read_input_tokens, report.usage.cache_creation_input_tokens, report.usage.ephemeral_5m_input_tokens ?? 0, report.usage.ephemeral_1h_input_tokens ?? 0];
      if (!counts.every((n) => Number.isInteger(n) && n >= 0)) throw new Refusal('Usage counts are whole numbers of tokens, never negative.');
      const cost = costOf(report.usage);
      this.store.append(caller, { type: 'usage.metered', data: { id: caller, usage: report.usage, cost } });
      const after = this.agent(caller);
      if (headroom(after) <= 0 && headroom(after) + cost > 0) {
        this.store.append('daemon', { type: 'budget.exhausted', data: { id: caller } });
        if (after.backend !== 'cloud') this.stopAtIdle.add(caller);
      }
    }
    if (report.state) this.setState(a.id, report.state);
  }
}
