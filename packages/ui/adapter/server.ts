// The built UI's entry, imported by the daemon: it renders a page or an
// endpoint for a request, with what the daemon knows as `Astro.locals`.
import { createApp } from "astro/app/entrypoint";

const app = createApp();

export function render(
  request: Request,
  locals: App.Locals,
): Promise<Response> {
  return app.render(request, { locals });
}
