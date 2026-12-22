import { answerConfirm, expect, expectMessage, open, setDay, test } from './fixtures.js';

test('tasks can be completed, skipped and reopened', async ({ page }) => {
  await open(page, 'planner');
  const progress = page.getByRole('img', { name: /tasks done$/ });
  await expect(progress).toHaveAccessibleName(/^0 of/);
  await page.getByRole('checkbox').first().check();
  await expect(progress).toHaveAccessibleName(/^1 of/);

  await page.getByRole('button', { name: 'Skip', exact: true }).first().click();
  const reopen = page.getByRole('button', { name: 'Skipped, reopen' });
  await expect(reopen).toBeVisible();
  await page.reload();
  await expect(progress).toHaveAccessibleName(/^1 of/);
  await reopen.click();
  await expect(reopen).toHaveCount(0);
});

test('overdue tasks are rescheduled', async ({ page }) => {
  await open(page, 'planner');
  await setDay(page, '2026-07-05');
  await page.reload();
  await expect(page.getByText(/tasks? (is|are) overdue/)).toBeVisible();
  await page.getByRole('button', { name: 'Reschedule' }).click();
  await expectMessage(page, /moved into free time|marked as missed/);
  await expect(page.getByText(/overdue/)).toHaveCount(0);
});

test('a new plan uses the time and dates given', async ({ page }) => {
  await open(page, 'planner');
  for (const input of await page.getByRole('spinbutton').all()) await input.fill('0');
  await expect(page.getByRole('button', { name: 'Create new plan' })).toBeDisabled();
  await page.getByRole('spinbutton', { name: /^Friday/ }).fill('60');
  await page.getByLabel('Length of plan').selectOption('1');
  await answerConfirm(page, true, () =>
    page.getByRole('button', { name: 'Create new plan' }).click(),
  );
  await expectMessage(page, 'Revision plan created.');
  await expect(page.getByRole('heading', { name: '30 Jun 2026 to 6 Jul 2026' })).toBeVisible();
  await expect(page.locator('.day')).toHaveCount(1);
  await expect(page.locator('.day h2')).toContainText('Friday');
});

test('upcoming assessments are added and removed', async ({ page }) => {
  await open(page, 'planner');
  await page.getByLabel('Subject').selectOption('Physics');
  await page.getByLabel('Title').fill('Practical exam');
  await page.getByLabel('Date').fill('2026-07-20');
  await page.getByRole('button', { name: 'Add assessment' }).click();
  await expect(page.getByText('Physics, Practical exam')).toBeVisible();
  await page.getByRole('button', { name: 'Delete Physics on 20 Jul 2026' }).click();
  await expect(page.getByText('Physics, Practical exam')).toHaveCount(0);
});

test('raising the priority of a topic raises its rank', async ({ page }) => {
  await open(page, 'priorities');
  const last = page.locator('.priorities > li').last();
  const topic = (await last.getByRole('link').textContent())!;
  const item = page.locator('.priorities > li').filter({ hasText: topic });
  const score = async () => Number(/\((\d+)\)/.exec((await item.textContent())!)![1]);
  const before = await score();

  await item.getByText('Why').click();
  await item.getByLabel('Your priority for this topic').selectOption('high');
  await expect.poll(score).toBeGreaterThan(before);
  await page.reload();
  expect(await score()).toBeGreaterThan(before);
});
