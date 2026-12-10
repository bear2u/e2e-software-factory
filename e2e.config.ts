import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { codex } from '@e2e-dev/acp';

const port = Number(process.env.APP_PORT ?? 5173);
const url = `http://localhost:${port}`;

export default {
  agents: {
    default: { executor: codex({ env: { OPENAI_API_KEY: '', CODEX_API_KEY: '' } }) },
  },
  targets: [
    {
      engine: web(),
      app: {
        url,
        readyUrl: url,
        command: {
          executable: 'pnpm',
          args: ['dev', '--port', String(port), '--strictPort'],
          reuseExisting: false,
          log: '.e2e/logs/app.log',
        },
      },
    },
  ],
} satisfies E2EConfig;
