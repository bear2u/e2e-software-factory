import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorized, validCI } from './github.mjs';
import { apply } from './verify.mjs';

test('Only owner authored, owner labeled open issues qualify', () => {
  const user = { login: 'bear2u' },
    label = { name: 'codex-local' };
  const issue = { state: 'open', user, labels: [label] };
  const event = { event: 'labeled', actor: user, label };
  assert.ok(authorized(issue, [event]));
  for (const change of [{ state: 'closed' }, { pull_request: {} }, { labels: [] }, { user: { login: 'other' } }])
    assert.ok(!authorized({ ...issue, ...change }, [event]));
  assert.ok(!authorized(issue, [event, { ...event, actor: { login: 'other' } }]));
  assert.ok(!authorized(issue, []));
});
test('Missing, skipped, duplicate and failing checks block merge', () => {
  const jobs = ['Lint, format, typecheck', 'e2e'].map((name) => ({ name, conclusion: 'success' }));
  assert.ok(validCI(jobs));
  for (const invalid of [
    [],
    jobs.slice(1),
    [...jobs, jobs[1]],
    ...['failure', 'skipped', null].map((conclusion) => [jobs[0], { ...jobs[1], conclusion }]),
  ])
    assert.ok(!validCI(invalid));
});
test('Generated changes cannot edit workflows or escape the app', () => {
  for (const path of ['../outside', '.github/workflows/ci.yml', 'package.json', 'tests/actions.ts'])
    assert.throws(() => apply('.', 0, { files: [{ path, content: 'bad' }], cases: [{}] }), /Invalid generated file/);
});
