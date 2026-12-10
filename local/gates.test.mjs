import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorized, snapshot, validCI } from './github.mjs';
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

test('PR activity preserves approval, edits and relabeling invalidate it', () => {
  const user = { login: 'bear2u' },
    label = { name: 'codex-local' };
  const issue = {
    number: 2,
    state: 'open',
    user,
    labels: [label],
    title: 'Clear',
    body: 'Keep B',
    updated_at: 'before',
  };
  const event = { event: 'labeled', actor: user, label, id: 1 };
  const snapshotBefore = snapshot(issue, [event]);
  assert.deepEqual(snapshot({ ...issue, updated_at: 'after' }, [event]), snapshotBefore);
  for (const change of [{ title: 'Other' }, { body: 'Remove all' }])
    assert.notDeepEqual(snapshot({ ...issue, ...change }, [event]), snapshotBefore);
  assert.notDeepEqual(snapshot(issue, [event, { ...event, id: 2 }]), snapshotBefore);
  assert.notDeepEqual(snapshot({ ...issue, lastEditedAt: '2026-12-10T11:12:00Z' }, [event]), snapshotBefore);
  assert.notDeepEqual(
    snapshot(issue, [event, { event: 'renamed', id: 3 }, { event: 'renamed', id: 4 }]),
    snapshotBefore,
  );
  assert.throws(() => snapshot(issue, []));
});
