import { ActionError, defineAction } from "astro:actions";
import { z } from "astro/zod";
import type { OwnerActs } from "@ap/shared";
import { programOf } from "../server/program.ts";

/**
 * What the owner does from the pages' islands, as Astro actions: each runs on
 * the server through `programOf`, as the pages read, so the islands never
 * address the host's API. A refusal comes back with the platform's reason.
 */
const act = async (
  locals: App.Locals,
  f: (acts: OwnerActs) => Promise<void>,
) => {
  const program = programOf(locals);
  if (program.access !== "owner")
    throw new ActionError({
      code: "UNAUTHORIZED",
      message: "Only the owner can do that.",
    });
  try {
    await f(program.act);
    return { ok: true };
  } catch (err) {
    throw new ActionError({
      code: "CONFLICT",
      message: err instanceof Error ? err.message : String(err),
    });
  }
};

export const server = {
  approve: defineAction({
    input: z.object({ project: z.string() }),
    handler: ({ project }, ctx) => act(ctx.locals, (a) => a.approve(project)),
  }),
  startLead: defineAction({
    input: z.object({
      name: z.string(),
      brief: z.string().min(1),
      goal: z.string().min(1),
      model: z.string(),
    }),
    handler: (lead, ctx) => act(ctx.locals, (a) => a.startLead(lead)),
  }),
  say: defineAction({
    input: z.object({ text: z.string().min(1) }),
    handler: ({ text }, ctx) => act(ctx.locals, (a) => a.say(text)),
  }),
  steer: defineAction({
    input: z.object({ condition: z.string().min(1) }),
    handler: ({ condition }, ctx) => act(ctx.locals, (a) => a.steer(condition)),
  }),
  changeSettings: defineAction({
    // Each left out or given: a key is never sent holding undefined.
    input: z.object({
      budget: z.number().exactOptional(),
      maxDepth: z.number().exactOptional(),
      maxLocal: z.number().exactOptional(),
      maxCloud: z.number().exactOptional(),
      defaultModel: z.string().exactOptional(),
    }),
    handler: (patch, ctx) => act(ctx.locals, (a) => a.changeSettings(patch)),
  }),
  stopAll: defineAction({
    handler: (_input, ctx) => act(ctx.locals, (a) => a.stopAll()),
  }),
};
