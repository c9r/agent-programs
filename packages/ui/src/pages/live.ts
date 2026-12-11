import type { APIRoute } from 'astro';

/**
 * When the program changes: a server-sent stream of the log's newest
 * sequence number, at most about once a second, which the page's live script
 * answers by asking for itself again. It carries nothing of the program but
 * that number; the page is what the server renders.
 */
export const GET: APIRoute = ({ locals, request }) => {
  if (locals.access !== 'owner') return new Response('owner token required', { status: 401 });
  const program = locals.program;
  const encoder = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try { controller.enqueue(encoder.encode(text)); } catch { stop(); }
      };
      let pending: ReturnType<typeof setTimeout> | null = null;
      const off = program.subscribe(() => {
        pending ??= setTimeout(() => { pending = null; send(`data: ${program.state.seq}\n\n`); }, 1000);
      });
      const ping = setInterval(() => send(': ping\n\n'), 15_000);
      stop = () => {
        off();
        clearInterval(ping);
        if (pending) clearTimeout(pending);
        stop = () => {};
      };
      request.signal.addEventListener('abort', () => { stop(); try { controller.close(); } catch { /* closed */ } });
      // Where the program is now, so a page rendered before a gap catches up.
      send(`retry: 2000\ndata: ${program.state.seq}\n\n`);
    },
    cancel() { stop(); },
  });
  return new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
};
