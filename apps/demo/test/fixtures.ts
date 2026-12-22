import { test as base, expect, type Page } from '@playwright/test';

export { expect };

/** The day on which every test takes place, a Tuesday. */
export const TODAY = '2026-06-30';

export async function setDay(page: Page, day: string): Promise<void> {
  await page.clock.setFixedTime(new Date(`${day}T10:00:00Z`));
}

export const test = base.extend({
  // Each test starts in a new browser profile, so the demo fills itself with sample data.
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    await setDay(page, TODAY);
    await use(page);
    expect(problems, 'errors in the browser console').toEqual([]);
  },
});

export async function open(page: Page, path: string): Promise<void> {
  await page.goto(`./#/${path}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** Answers the next confirmation, and fails if none appears. */
export async function answerConfirm(
  page: Page,
  accept: boolean,
  action: () => Promise<void>,
): Promise<void> {
  const answered = page
    .waitForEvent('dialog')
    .then((dialog) => (accept ? dialog.accept() : dialog.dismiss()));
  await action();
  await answered;
}

export async function deleteEverything(page: Page): Promise<void> {
  await open(page, 'settings');
  await answerConfirm(page, true, () =>
    page.getByRole('button', { name: 'Delete all records' }).click(),
  );
  await expectMessage(page, 'All records deleted.');
}

export async function chooseFile(page: Page, name: string, content: string): Promise<void> {
  await page
    .locator('input[type=file]')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });
}

export async function importFile(page: Page, name: string, content: string): Promise<void> {
  await open(page, 'import');
  await chooseFile(page, name, content);
  await page.getByRole('button', { name: /^Import \d+ assessment/ }).click();
  await expectMessage(page, /imported\.$/);
}

export async function expectMessage(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.locator('.toast')).toContainText(text);
}

/** The value shown beside a term such as "Errors" in a list of figures. */
export function figure(page: Page, term: string) {
  return page
    .locator('dl > div')
    .filter({ has: page.locator('dt', { hasText: new RegExp(`^${term}$`) }) })
    .locator('dd');
}
