import { readFileSync } from 'node:fs';
import { Template, defaultBuildLogger } from 'e2b';
import { loadFactoryConfig } from '../src/config.ts';

// Both templates come from the Playwright image whose version matches @e2e-dev/web.
const PLAYWRIGHT_IMAGE = 'mcr.microsoft.com/playwright:v1.65.1-noble';

// The Claude Code binary in the sandbox must match the Agent SDK version the host runs.
const sdkVersion: string = JSON.parse(
  readFileSync(new URL('../../node_modules/@anthropic-ai/claude-agent-sdk/package.json', import.meta.url), 'utf8'),
).version;

const config = await loadFactoryConfig();
const only = process.argv[2];

// Workspace: where the agents clone the repo, write code, start the app, and run e2e.
const workspace = Template()
  .fromImage(PLAYWRIGHT_IMAGE)
  .setUser('root')
  .aptInstall(['git', 'ripgrep', 'ffmpeg', 'jq', 'curl', 'unzip', 'xz-utils'], { noInstallRecommends: true })
  .runCmd([
    // e2e needs Node 22.22.3+ or 24.8+.
    'npm install -g n && n 24 && hash -r',
    'npm install -g --allow-scripts=pnpm pnpm@12',
    `npm install -g @anthropic-ai/claude-agent-sdk-linux-x64@${sdkVersion}`,
    'ls -la "$(npm root -g)/@anthropic-ai/claude-agent-sdk-linux-x64"',
    'ln -sf "$(npm root -g)/@anthropic-ai/claude-agent-sdk-linux-x64/claude" /usr/local/bin/claude',
    'claude --version && node --version && pnpm --version',
  ])
  .setUser('user')
  .setWorkdir('/home/user')
  .runCmd([
    // The image's PLAYWRIGHT_BROWSERS_PATH doesn't reach sandbox commands, so point Playwright's
    // default cache at the image's browsers and ffmpeg (needed for video recording).
    'mkdir -p ~/.cache && ln -sfn /ms-playwright ~/.cache/ms-playwright',
    'git config --global user.name "e2e factory"',
    'git config --global user.email "factory@e2e.dev"',
    'git config --global init.defaultBranch main',
  ]);

// Chromium: the browser sandbox that e2bBrowsers() from @e2e-dev/e2b leases for e2e runs.
const chromium = Template().fromImage(PLAYWRIGHT_IMAGE);

if (!only || only === 'workspace') {
  console.log(`Building ${config.sandbox.template} (Claude Code ${sdkVersion})`);
  await Template.build(workspace, config.sandbox.template, {
    cpuCount: 4,
    memoryMB: 8192,
    onBuildLogs: defaultBuildLogger(),
  });
}

if (!only || only === 'chromium') {
  console.log('Building e2e-chromium');
  await Template.build(chromium, 'e2e-chromium', {
    cpuCount: 4,
    memoryMB: 4096,
    onBuildLogs: defaultBuildLogger(),
  });
}
