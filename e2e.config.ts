import { existsSync, readFileSync } from 'node:fs';
import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { e2bBrowsers } from '@e2e-dev/e2b/web';
import { gateway } from 'ai';
import { splitFrontmatter } from './factory/src/prompts.ts';

if (existsSync('.env')) process.loadEnvFile('.env');

// The verification agent's model and system prompt live in Markdown, next to the factory's other prompts.
const verifier = splitFrontmatter(readFileSync(new URL('./factory/prompts/e2e-verifier.md', import.meta.url), 'utf8'));
const model = String(verifier.data.model ?? 'openai/gpt-6-luna');
const reasoningEffort = String(verifier.data.reasoningEffort ?? 'high');

const port = Number(process.env.APP_PORT ?? 5173);
const localUrl = `http://localhost:${port}`;

export default {
  agents: {
    default: {
      // The Vercel AI Gateway serves the model id and reads AI_GATEWAY_API_KEY.
      model: gateway(model),
      providerOptions: { openai: { reasoningEffort } },
      system: verifier.body,
    },
  },
  targets: [
    {
      // In the factory, Chromium runs in its own E2B sandbox (E2E_BROWSER=e2b) and opens the
      // app through the workspace sandbox's public URL. Locally, it runs on this machine.
      engine: web(
        process.env.E2E_BROWSER === 'e2b'
          ? {
              browser: e2bBrowsers(),
              // The workspace sandbox's URL is private; this header is its traffic access token.
              headers: { 'e2b-traffic-access-token': process.env.APP_TRAFFIC_TOKEN ?? '' },
            }
          : {},
      ),
      app: {
        url: process.env.APP_URL ?? localUrl,
        readyUrl: localUrl,
        command: {
          executable: 'pnpm',
          args: ['dev', '--port', String(port), '--strictPort'],
          reuseExisting: true,
          log: '.e2e/logs/app.log',
        },
      },
    },
  ],
} satisfies E2EConfig;
