import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';

// A static shell: the owner's port serves it, and the client reads the program
// from the same origin's /api. For design work, `astro dev` sits in front of a
// daemon's owner port named by AP_API, login links included, so the page
// reloads as the CSS changes.
const daemon = process.env.AP_API;

export default defineConfig({
  devToolbar: { enabled: false },
  integrations: [preact()],
  output: 'static',
  vite: { server: daemon ? { proxy: { '/api': daemon, '/login': daemon } } : {} },
});
