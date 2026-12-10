import { readdirSync, readFileSync } from 'node:fs';
import { test, expect } from 'e2e';
import { z } from 'zod';

const cases = z
  .array(
    z.object({
      name: z.string().min(1).max(150),
      steps: z.array(z.string().max(200)).min(2).max(45),
    }),
  )
  .min(1)
  .max(12);

const folder = new URL('../cases/', import.meta.url);
test.describe('issue acceptance', () => {
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.json'))) {
    for (const scenario of cases.parse(JSON.parse(readFileSync(new URL(file, folder), 'utf8')))) {
      test(file + ' ' + scenario.name, async ({ app, screen }) => {
        await app.open('/');
        let assertions = 0;
        for (const step of scenario.steps) {
          const split = step.indexOf(':');
          if (split < 1) throw new Error('Expected action:value');
          const action = step.slice(0, split);
          const value = step.slice(split + 1);
          const checkbox = screen.getByRole('checkbox', value);
          const button = screen.getByRole('button', value);
          if (['add', 'toggle', 'click', 'reload', 'shot'].includes(action)) {
            if (assertions) throw new Error('Actions must precede checks');
            switch (action) {
              case 'add':
                await screen.getByRole('textbox', 'New todo').fill(value);
                await screen.getByRole('button', 'Add').tap();
                break;
              case 'toggle':
                await checkbox.tap();
                break;
              case 'click':
                await button.tap();
                break;
              case 'reload':
                await app.open('/');
                break;
              case 'shot':
                if (!/^[a-z0-9-]{1,40}$/.test(value)) throw new Error('Invalid screenshot name');
                await app.screenshot(value);
                break;
            }
            continue;
          }
          assertions++;
          switch (action) {
            case 'count':
              await expect(screen.getByRole('listitem')).toHaveCount(Number(value));
              break;
            case 'remaining':
              await expect(screen.getByRole('status', 'Remaining')).toHaveText(value + ' remaining');
              break;
            case 'open':
              await expect(checkbox).toBeVisible();
              await expect(checkbox).not.toBeChecked();
              break;
            case 'done':
              await expect(checkbox).toBeChecked();
              break;
            case 'absent':
              await expect(checkbox).toHaveCount(0);
              break;
            case 'visible':
              await expect(button).toBeVisible();
              break;
            case 'hidden':
              await expect(button).toBeHidden();
              break;
            default:
              throw new Error('Unknown assertion: ' + action);
          }
        }
        if (!assertions) throw new Error('Missing acceptance checks');
      });
    }
  }
});
