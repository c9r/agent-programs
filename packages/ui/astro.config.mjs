import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';

// A static shell: the owner's port serves it, and the client reads the program
// from the same origin's /api.
export default defineConfig({
  devToolbar: { enabled: false },
  integrations: [preact()],
  output: 'static',
  vite: { server: { proxy: { '/api': process.env.AP_API ?? 'http://127.0.0.1:7703' } } },
});
