import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { AgentId } from '@ap/shared';
import { Refusal, type Platform } from './platform.ts';

/** The tools only the program-mod calls. The mod hides them from Claude. */
export const MOD_TOOLS = ['inbox', 'guide', 'meter'] as const;

function text(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] };
}

async function run(fn: () => unknown): Promise<CallToolResult> {
  try {
    return text(await fn());
  } catch (err) {
    if (err instanceof Refusal) return { isError: true, content: [{ type: 'text', text: err.message }] };
    throw err;
  }
}

const tokens = z.number().int().nonnegative();
const usageSchema = z.object({
  model: z.string(),
  input_tokens: tokens,
  output_tokens: tokens,
  cache_read_input_tokens: tokens,
  cache_creation_input_tokens: tokens,
  ephemeral_5m_input_tokens: tokens.optional(),
  ephemeral_1h_input_tokens: tokens.optional(),
});

/** Builds the `program` MCP server for one authenticated agent. */
export function programServer(platform: Platform, caller: AgentId, request?: AbortSignal): McpServer {
  const s = new McpServer({ name: 'program', version: '0.1.0' });

  s.registerTool('whoami', {
    description: 'Your place in the program: your name, role, project, supervisor, goal, budget, and your direct reports with their states.',
    inputSchema: {},
  }, () => run(() => platform.whoami(caller)));

  s.registerTool('spawn', {
    description:
      'Start a direct report: a new agent in its own Claude Code session, working toward `goal` until it holds. ' +
      'Its brief is its first message, so say who it reports to (you), what to do, and how to report back. ' +
      'For the program lead, naming an approved `project` starts that project\'s lead, funded from the project. ' +
      'Anyone else gives the report `budget` (notional USD) from their own headroom. ' +
      'The platform refuses a spawn past the program\'s depth, concurrency or budget limits, and says which.',
    inputSchema: {
      name: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/).describe('Unique in the program, lowercase with dashes. Others message it by this name.'),
      brief: z.string().describe('Its first message.'),
      goal: z.string().describe('The condition it works toward, checked by Claude Code\'s /goal.'),
      project: z.string().optional().describe('Program lead only: the approved project whose lead this is.'),
      model: z.string().optional().describe('Model alias, such as haiku or opus. Defaults to the program\'s default.'),
      budget: z.number().positive().optional().describe('Notional USD from your headroom. Required except for a project lead.'),
      backend: z.enum(['local', 'cloud']).optional().describe('Where its session runs: `local` (the default), on the owner\'s machine, or `cloud`, in a Claude Code cloud session. The program caps each.'),
    },
  }, (a) => run(() => platform.spawn(caller, a)));

  s.registerTool('goal', {
    description:
      'Set a new goal for a direct report, or for yourself if you leave out `name`. The agent works toward it until it holds. ' +
      'This is how a lead steers: change the goal, and the report\'s session takes it up.',
    inputSchema: { name: z.string().optional(), condition: z.string() },
  }, (a) => run(() => platform.goal(caller, a.name, a.condition)));

  s.registerTool('status', {
    description: 'The state and spend of one direct report, or of all of them. For the program lead, also the projects and whether the owner has approved each.',
    inputSchema: { name: z.string().optional() },
  }, (a) => run(() => platform.status(caller, a.name)));

  s.registerTool('stop', {
    description: 'Stop a direct report\'s session. Its unspent budget returns to you, and its own reports become yours.',
    inputSchema: { name: z.string() },
  }, (a) => run(() => platform.stop(caller, a.name)));

  s.registerTool('fund', {
    description: 'Give a direct report more budget from your own headroom.',
    inputSchema: { name: z.string(), amount: z.number().positive() },
  }, (a) => run(() => platform.fund(caller, a.name, a.amount)));

  s.registerTool('retire', {
    description: 'Retire a direct report and hand its reports to `successor` (another of your reports) or to you.',
    inputSchema: { name: z.string(), successor: z.string().optional() },
  }, (a) => run(() => platform.retire(caller, a.name, a.successor)));

  s.registerTool('send', {
    description:
      'Send a message to one or more agents by name, or to "owner". It reaches each recipient\'s session as a message from you. ' +
      'Keep it short, and point to files and SHAs instead of pasting them.',
    // Lenient about shape: a single name, or `message` for `text`. A failed
    // send made in parallel with a wait would leave an agent waiting on a
    // report it never sent.
    inputSchema: {
      to: z.union([z.string(), z.array(z.string()).min(1)]),
      text: z.string().min(1).optional(),
      message: z.string().min(1).optional().describe('Same as text.'),
    },
  }, (a) => run(() => {
    const text = a.text ?? a.message;
    if (!text) throw new Refusal('Give the message in `text`.');
    return platform.send(caller, typeof a.to === 'string' ? [a.to] : a.to, text);
  }));

  s.registerTool('wait', {
    description:
      'Wait for a message or a new goal, when you have nothing to do until one arrives: a report\'s result, a reply, an approval. ' +
      'Returns the messages as soon as any arrive, or after `seconds` (default and at most 240) with nothing; then call it again. ' +
      'Waiting this way costs nothing. Ending your turn to wait does not work while you have a goal: Claude Code sends you back to it.',
    inputSchema: { seconds: z.number().int().nonnegative().max(240).optional() },
    // A wait whose caller has gone, cancelled or disconnected, must not take
    // messages it can't deliver.
  }, (a, extra) => run(() => platform.wait(caller, a.seconds, request ? AbortSignal.any([extra.signal, request]) : extra.signal)));

  s.registerTool('project', {
    description:
      'Program lead only: propose a new project with a budget from the program\'s headroom. ' +
      'The owner approves it out of band; until then, `spawn` refuses its lead.',
    inputSchema: {
      name: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
      budget: z.number().positive(),
      purpose: z.string().describe('What the project is for and why now: what the owner reads to approve it.'),
    },
  }, (a) => run(() => platform.project(caller, a.name, a.budget, a.purpose)));

  s.registerTool('inbox', {
    description: 'Internal to the program-mod. Do not call it.',
    inputSchema: {},
  }, () => run(() => platform.inbox(caller)));

  s.registerTool('guide', {
    description: 'Internal to the program-mod. Do not call it.',
    inputSchema: {},
  }, () => run(() => platform.guide(caller)));

  s.registerTool('meter', {
    description: 'Internal to the program-mod. Do not call it.',
    inputSchema: { usage: usageSchema.optional(), state: z.enum(['working', 'idle']).optional(), entered: z.array(z.string()).optional() },
  }, (a) => run(() => { platform.meter(caller, a); return 'ok'; }));

  return s;
}
