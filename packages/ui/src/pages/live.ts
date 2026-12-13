import type { APIRoute } from "astro";
import { programOf } from "../server/program.ts";

/** The stream that tells an open page the program changed; see `programOf`. */
export const GET: APIRoute = ({ locals, request }) =>
  programOf(locals).live(request);
