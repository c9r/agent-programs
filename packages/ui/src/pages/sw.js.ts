/**
 * The owner UI's service worker, written in TypeScript
 * (src/service-worker/sw.ts) and served as /sw.js with its types stripped.
 * Prerendered, so the build writes it beside the other static assets and
 * the daemon serves it like them; `astro dev` renders it on request.
 */

import { stripTypeScriptTypes } from "node:module";
import type { APIRoute } from "astro";
import source from "../service-worker/sw.ts?raw";

export const prerender = true;

export const GET: APIRoute = () =>
  new Response(stripTypeScriptTypes(source), {
    headers: { "content-type": "text/javascript; charset=utf-8" },
  });
