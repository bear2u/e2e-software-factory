import { expect } from 'e2e';
import { test } from './actions.ts';

test.describe('remaining count', { tags: ['todos'] }, () => {
  test.beforeEach(async ({ app }) => {
    await app.open('/');
  });

  const remaining = 'Remaining';
  const title = 'Write the release notes';
  const other = 'Book the venue';
  const third = 'Order the snacks';
  const addTodo = 'Add a todo named {title}';
  const markDone = 'Mark {title} as done';

  test('counts a new todo as remaining', async ({ act, screen }) => {
    await act(addTodo, { params: { title } });

    await expect(screen.getByRole('checkbox', title)).not.toBeChecked();
    await expect(screen.getByRole('status', remaining)).toHaveText('1 remaining');
  });

  test('counts each added todo', async ({ act, screen }) => {
    await act(addTodo, { params: { title: other } });
    await screen.getByRole('checkbox', other).waitFor();

    await act(addTodo, { params: { title } });

    await expect(screen.getByRole('checkbox', title)).toBeVisible();
    await expect(screen.getByRole('status', remaining)).toHaveText('2 remaining');
  });

  test('excludes a completed todo', async ({ act, screen }) => {
    const todo = screen.getByRole('checkbox', title);
    await act(addTodo, { params: { title: other } });
    await act(addTodo, { params: { title } });
    await todo.waitFor();

    // The second todo shown: this list adds new todos at the end.
    await act(markDone, { params: { title } });

    await expect(todo).toBeChecked();
    await expect(screen.getByRole('checkbox', other)).not.toBeChecked();
    await expect(screen.getByRole('status', remaining)).toHaveText('1 remaining');
  });

  test('excludes every completed todo among several', async ({ act, screen }) => {
    const todo = screen.getByRole('checkbox', title);
    await act(addTodo, { params: { title: other } });
    await act(addTodo, { params: { title } });
    await act(addTodo, { params: { title: third } });
    await screen.getByRole('checkbox', third).waitFor();

    await act(markDone, { params: { title } });

    await expect(todo).toBeChecked();
    await expect(screen.getByRole('checkbox', other)).not.toBeChecked();
    await expect(screen.getByRole('checkbox', third)).not.toBeChecked();
    await expect(screen.getByRole('status', remaining)).toHaveText('2 remaining');
  });

  test('counts a todo again when it is unchecked', async ({ act, screen }) => {
    const todo = screen.getByRole('checkbox', title);
    await act(addTodo, { params: { title: other } });
    await act(addTodo, { params: { title } });
    await todo.waitFor();
    await act(markDone, { params: { title } });
    await screen.getByRole('checkbox', title, { checked: true }).waitFor();

    await act('Mark {title} as not done', { params: { title } });

    await expect(todo).not.toBeChecked();
    await expect(screen.getByRole('status', remaining)).toHaveText('2 remaining');
  });

  test('shows zero when every todo is done', async ({ act, screen }) => {
    const todo = screen.getByRole('checkbox', title);
    await act(addTodo, { params: { title } });
    await todo.waitFor();

    await act(markDone, { params: { title } });

    await expect(todo).toBeChecked();
    await expect(screen.getByRole('status', remaining)).toHaveText('0 remaining');
  });

  test('drops a deleted todo from the count', async ({ act, screen }) => {
    await act(addTodo, { params: { title: other } });
    await act(addTodo, { params: { title } });
    await screen.getByRole('checkbox', title).waitFor();

    await act('Delete the todo named {title}', { params: { title } });

    await expect(screen.getByRole('checkbox', title)).toHaveCount(0);
    await expect(screen.getByRole('checkbox', other)).toBeVisible();
    await expect(screen.getByRole('status', remaining)).toHaveText('1 remaining');
  });

  test('keeps the count when a done todo is deleted', async ({ act, screen }) => {
    await act(addTodo, { params: { title: other } });
    await act(addTodo, { params: { title } });
    await screen.getByRole('checkbox', title).waitFor();
    await act(markDone, { params: { title } });
    await screen.getByRole('checkbox', title, { checked: true }).waitFor();

    await act('Delete the todo named {title}', { params: { title } });

    await expect(screen.getByRole('checkbox', title)).toHaveCount(0);
    await expect(screen.getByRole('checkbox', other)).not.toBeChecked();
    await expect(screen.getByRole('status', remaining)).toHaveText('1 remaining');
  });

  test('hides the count when the list is empty', async ({ screen }) => {
    await expect(screen.getByText('Nothing to do yet.')).toBeVisible();
    await expect(screen.getByRole('status', remaining)).toBeHidden();
  });

  test('keeps the count after a reload', async ({ act, app, screen }) => {
    await act(addTodo, { params: { title: other } });
    await act(addTodo, { params: { title } });
    await screen.getByRole('checkbox', title).waitFor();
    await act(markDone, { params: { title } });
    await screen.getByRole('checkbox', title, { checked: true }).waitFor();

    await app.open('/');

    await expect(screen.getByRole('checkbox', title)).toBeChecked();
    await expect(screen.getByRole('checkbox', other)).not.toBeChecked();
    await expect(screen.getByRole('status', remaining)).toHaveText('1 remaining');
  });
});
