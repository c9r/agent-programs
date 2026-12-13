import { defineMiddleware } from "astro:middleware";
import { remoteSource } from "./lib/remote.ts";

// The daemon hands every request the program and who is asking. Under
// `astro dev` nothing does, so the dev server reads the daemon named by
// AP_API with the owner token in AP_TOKEN, and treats this machine's browser
// as the owner.
let remote: ReturnType<typeof remoteSource> | null = null;

export const onRequest = defineMiddleware(async (context, next) => {
  // App.Locals says the daemon always sets the program; under `astro dev`
  // nothing has, so it is missing until this sets it.
  if (import.meta.env.DEV && context.locals.program === undefined) {
    const base = process.env.AP_API ?? "",
      token = process.env.AP_TOKEN ?? "";
    if (base === "" || token === "")
      return new Response(
        "Set AP_API and AP_TOKEN to a running daemon's owner URL and token.",
        { status: 503 },
      );
    remote ??= remoteSource(base, token);
    await remote.ready;
    context.locals.program = remote.source;
    context.locals.access = "owner";
  }
  return next();
});
