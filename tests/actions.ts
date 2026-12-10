import { test as base } from 'e2e';

type Act = (goal: string, options: { params: { title: string } }) => Promise<void>;

// Keep the same assertions in GitHub Actions without copying a ChatGPT login there.
export const test = base.extend<{ act: Act }>({
  act: async ({ agent, screen }, use) => {
    await use(async (goal, options) => {
      if (process.env.GITHUB_ACTIONS !== 'true' && process.env.LOCATOR_ONLY !== '1') {
        await agent.act(goal, options);
        return;
      }
      const { title } = options.params;
      switch (goal) {
        case 'Add a todo named {title}':
          await screen.getByRole('textbox', 'New todo').fill(title);
          await screen.getByRole('button', 'Add').tap();
          break;
        case 'Mark {title} as done':
        case 'Mark {title} as not done':
          await screen.getByRole('checkbox', title, { checked: goal.includes('not done') }).tap();
          break;
        case 'Delete the todo named {title}':
          await screen.getByRole('button', 'Delete ' + title).tap();
          break;
        default:
          throw new Error('Unsupported CI action: ' + goal);
      }
    });
  },
});
