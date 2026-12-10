import { setTimeout as sleep } from 'node:timers/promises';
import { run } from './verify.mjs';

export const repo = 'bear2u/e2e-software-factory';
const owner = 'bear2u';
const label = 'codex-local';
const gh = (...args) => run(process.cwd(), 'gh', ...args);
const api = (path, ...args) => JSON.parse(gh('api', 'repos/' + repo + '/' + path, ...args));
export const main = () => api('commits/main').sha;
const lastLabel = (events) => events.findLast((e) => e.event === 'labeled' && e.label.name === label);
export function authorized(issue, events) {
  const event = lastLabel(events);
  return (
    issue.state === 'open' &&
    !issue.pull_request &&
    issue.user.login === owner &&
    issue.labels.some((l) => l.name === label) &&
    event?.actor?.login === owner
  );
}
export function readIssue(n) {
  const issue = api('issues/' + n);
  const events = api('issues/' + n + '/events?per_page=100', '--paginate', '--slurp').flat();
  const query =
    'query($n:Int!){repository(owner:"bear2u",name:"e2e-software-factory"){issue(number:$n){lastEditedAt}}}';
  const { lastEditedAt } = JSON.parse(gh('api', 'graphql', '-f', 'query=' + query, '-F', 'n=' + n)).data.repository
    .issue;
  if (lastEditedAt === undefined) throw new Error('Missing edit history');
  return snapshot({ ...issue, lastEditedAt }, events);
}
// GitHub also updates updated_at when it links the new PR to the issue.
export function snapshot(issue, events) {
  if (!authorized(issue, events) || !lastLabel(events).id)
    throw new Error('Expected an open issue authored and labeled by ' + owner);
  return {
    number: issue.number,
    title: issue.title,
    body: issue.body,
    labelEvent: lastLabel(events).id,
    lastEditedAt: issue.lastEditedAt,
    renameEvent: events.findLast((e) => e.event === 'renamed')?.id ?? null,
  };
}
export function pending() {
  return api('issues?state=open&creator=' + owner + '&labels=' + label + '&per_page=100')
    .filter((i) => !i.pull_request)
    .map((i) => i.number);
}
export function validCI(jobs) {
  return ['Lint, format, typecheck', 'e2e'].every((name) => {
    const matches = jobs.filter((j) => j.name === name);
    return matches.length === 1 && matches[0].conclusion === 'success';
  });
}
export function assertCurrent(issue, base) {
  if (
    gh('api', 'user', '--jq', '.login') !== owner ||
    main() !== base ||
    JSON.stringify(readIssue(issue.number)) !== JSON.stringify(issue)
  )
    throw new Error('Account, issue or main changed');
}
export async function mergeChecked(number, sha, base, check) {
  for (let i = 0; i < 90; i++) {
    const pr = api('pulls/' + number);
    if (
      pr.state !== 'open' ||
      pr.draft ||
      pr.head.sha !== sha ||
      pr.head.repo.full_name !== repo ||
      pr.base.ref !== 'main' ||
      pr.base.sha !== base
    )
      throw new Error('PR changed');
    const runs = api('actions/workflows/ci.yml/runs?event=pull_request&head_sha=' + sha).workflow_runs;
    const ci = runs.find((r) => r.head_sha === sha && r.pull_requests.some((p) => p.number === number));
    if (ci?.status === 'completed') {
      if (ci.conclusion !== 'success' || !validCI(api('actions/runs/' + ci.id + '/jobs').jobs))
        throw new Error('CI failed or checks missing');
      check();
      const result = api('pulls/' + number + '/merge', '-X', 'PUT', '-f', 'merge_method=squash', '-f', 'sha=' + sha);
      if (!result.merged) throw new Error('Merge rejected');
      return result.sha;
    }
    await sleep(10000);
  }
  throw new Error('CI timeout');
}
export async function publish(root, issue, { base, sha, shots }) {
  assertCurrent(issue, base);
  const branch = 'codex-local/issue-' + issue.number;
  run(
    root,
    'git',
    '-c',
    'credential.helper=',
    '-c',
    'credential.helper=!gh auth git-credential',
    'push',
    'https://github.com/' + repo + '.git',
    sha + ':refs/heads/' + branch,
  );
  const images = shots.map(
    (path, i) => '![Evidence ' + (i + 1) + '](https://raw.githubusercontent.com/' + repo + '/' + sha + '/' + path + ')',
  );
  const pr = api(
    'pulls',
    '-f',
    'head=' + branch,
    '-f',
    'base=main',
    '-f',
    'title=Resolve #' + issue.number + ' with local Codex',
    '-f',
    'body=' +
      ['Closes #' + issue.number, 'Local checks and independent review passed on ' + sha, ...images].join('\n\n'),
  );
  console.log(pr.html_url);
  return mergeChecked(pr.number, sha, base, () => assertCurrent(issue, base));
}
