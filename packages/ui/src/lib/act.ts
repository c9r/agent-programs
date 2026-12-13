import { actions } from "astro:actions";

export { actions };

/** An action's outcome as an island shows it: done, or the reason it wasn't. */
export async function outcome(
  call: Promise<{ error?: { message: string } | undefined }>,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await call;
    return r.error ? { ok: false, error: r.error.message } : { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
