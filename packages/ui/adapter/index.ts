import type { AstroIntegration } from 'astro';

/**
 * The daemon as an Astro adapter. The daemon renders the owner's pages in its
 * own process, from the program state it already holds, so the build is a
 * module it imports (`dist/server/entry.mjs`, exporting `render`) beside the
 * static assets it serves (`dist/client`). Nothing here listens on a port.
 */
export default function daemon(): AstroIntegration {
  return {
    name: 'agent-programs-daemon',
    hooks: {
      'astro:config:done': ({ setAdapter }) => {
        setAdapter({
          name: 'agent-programs-daemon',
          entrypointResolution: 'auto',
          serverEntrypoint: new URL('./server.ts', import.meta.url),
          supportedAstroFeatures: {
            serverOutput: 'stable',
            staticOutput: 'unsupported',
            hybridOutput: 'stable',
            sharpImageService: 'unsupported',
          },
        });
      },
    },
  };
}
