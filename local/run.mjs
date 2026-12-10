import { mkdirSync, mkdtempSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { generate } from './model.mjs';
import { run, verify, json, save } from './verify.mjs';
import { assertCurrent, pending, publish, readIssue, repo } from './github.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const logs = join(root, '.factory/local');
mkdirSync(logs, { recursive: true });
const [mode, flag, ...extra] = process.argv.slice(2);
if (
  extra.length ||
  (flag !== undefined && flag !== '--publish') ||
  !/^(demo|scan|watch|[1-9]\d*)$/.test(mode ?? '') ||
  (flag && ['demo', 'scan'].includes(mode))
)
  throw new Error('Use demo | scan | <number> [--publish] | watch [--publish]');
const live = flag === '--publish';

async function processIssue(number) {
  const issue = number ? readIssue(number) : json(join(root, 'local/example.json'));
  const dir = live ? join(logs, 'issue-' + number) : mkdtempSync(join(logs, 'trial-'));
  if (live) mkdirSync(dir);
  console.log(dir);
  save(join(dir, 'issue.json'), issue);
  const work = join(dir, 'work');
  const origin = number ? 'https://github.com/' + repo + '.git' : root;
  run(dir, 'git', 'clone', '-q', '--no-local', '--single-branch', origin, work);
  if (number) {
    const base = run(work, 'git', 'rev-parse', 'HEAD');
    assertCurrent(issue, base);
    const last = join(logs, 'last-merge.json');
    const trusted = existsSync(last) ? json(last) : {};
    const tree = run(work, 'git', 'rev-parse', 'HEAD^{tree}');
    if (run(root, 'git', 'rev-parse', 'HEAD^{tree}') !== tree && !(trusted.merged === base && trusted.tree === tree))
      throw new Error('Sync local checkout with reviewed main before processing');
  }
  const start = Date.now();
  const build = generate(dir, work, issue);
  const reviewed = verify(dir, work, issue, build);
  save(join(dir, 'approved.json'), reviewed);
  const merged = live ? await publish(work, issue, reviewed) : null;
  if (merged) save(join(logs, 'last-merge.json'), { merged, tree: run(work, 'git', 'rev-parse', 'HEAD^{tree}') });
  const result = { ...reviewed, merged, seconds: (Date.now() - start) / 1000 };
  save(join(dir, 'result.json'), result);
  console.log(result);
}
if (mode === 'scan') console.log(pending());
else if (mode === 'watch') {
  const seen = new Set();
  for (;;) {
    for (const n of pending()) {
      if (seen.has(n) || existsSync(join(logs, 'issue-' + n))) continue;
      seen.add(n);
      try {
        await processIssue(n);
      } catch (error) {
        console.error(error.message);
      }
    }
    await sleep(60000);
  }
} else await processIssue(Number(mode) || 0);
