import { readFile } from 'node:fs/promises';
import {
  answerConfirm,
  chooseFile,
  deleteEverything,
  expect,
  expectMessage,
  figure,
  importFile,
  open,
  test,
} from './fixtures.js';

const HEADER = 'subject,topic,score,maximumScore,assessedAt,assessmentType';

test('figures come from the records and the settings', async ({ page }) => {
  await deleteEverything(page);
  // 40% was 180 days ago, one half-life, so it counts half: (0.5 × 40 + 70) / 1.5 = 60.
  await importFile(
    page,
    'results.csv',
    `${HEADER}\nHistory,Reformation,20,50,2026-01-01,test\nHistory,Reformation,35,50,2026-06-30,test`,
  );
  await open(page, 'overview');
  await expect(page.locator('.hero-value')).toHaveText('60%');

  // With 90 days it is two half-lives old: (0.25 × 40 + 70) / 1.25 = 64.
  await open(page, 'settings');
  await page.getByRole('slider', { name: 'Recency half-life' }).fill('90');
  await open(page, 'overview');
  await expect(page.locator('.hero-value')).toHaveText('64%');
  await page.reload();
  await expect(page.locator('.hero-value')).toHaveText('64%');

  await open(page, 'settings');
  await page.getByRole('button', { name: 'Restore defaults' }).click();
  await open(page, 'overview');
  await expect(page.locator('.hero-value')).toHaveText('60%');
});

test('an import is previewed, and saved only when confirmed', async ({ page }) => {
  await open(page, 'import');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(figure(page, 'Ready to import')).toHaveText('3');
  await expect(figure(page, 'Duplicates left out')).toHaveText('1');
  await expect(figure(page, 'Errors')).toHaveText('1');
  await expect(page.getByRole('row', { name: /^8 .*must not exceed maximumScore/ })).toBeVisible();

  await page.getByRole('button', { name: 'Cancel' }).click();
  await open(page, 'subjects');
  await expect(page.getByRole('link', { name: /^Chemistry/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Biology/ })).toHaveCount(0);

  await open(page, 'import');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await page.getByRole('button', { name: 'Import 3 assessments' }).click();
  await expectMessage(page, '3 assessments imported.');
  await open(page, 'subjects');
  await expect(page.getByRole('link', { name: /^Biology/ })).toBeVisible();

  // The same file again adds nothing.
  await open(page, 'import');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(figure(page, 'Ready to import')).toHaveText('0');
  await expect(page.getByRole('button', { name: 'Import 0 assessments' })).toBeDisabled();
});

test('results are listed however the subject was typed', async ({ page }) => {
  await deleteEverything(page);
  await importFile(
    page,
    'essays.csv',
    `${HEADER}\nHistory,Reformation,10,20,2026-06-01,essay\nhistory,reformation,20,20,2026-06-02,essay`,
  );
  await open(page, 'subjects/History');
  await expect(page.getByRole('list', { name: 'Results' }).getByRole('listitem')).toHaveCount(2);
  await open(page, 'history');
  await page.getByRole('combobox', { name: 'Subject' }).first().selectOption('History');
  await expect(page.locator('main tbody tr')).toHaveCount(2);
  await expect(page.locator('main tbody').getByText('Essay').first()).toBeVisible();
});

test('files that cannot be read are explained', async ({ page }) => {
  await open(page, 'import');
  await chooseFile(page, 'broken.json', '{oops');
  await expect(page.getByRole('main')).toContainText(/not valid JSON/i);

  await chooseFile(page, 'uk.csv', `${HEADER}\nHistory,Reformation,20,50,30/06/2026,test`);
  await expect(figure(page, 'Errors')).toHaveText('1');
  await page.getByLabel('Dates are written as').selectOption('dmy');
  await expect(figure(page, 'Errors')).toHaveText('0');
  await expect(page.getByRole('cell', { name: '30 Jun 2026' })).toBeVisible();
});

test('an assessment is validated, added, compared and deleted', async ({ page }) => {
  await open(page, 'history');
  const add = async (score: string, date: string, title: string) => {
    await page.getByRole('button', { name: 'Add assessment' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Subject').fill('Biology');
    await dialog.getByLabel('Title').fill(title);
    await dialog.getByLabel('Maximum score').fill('40');
    await dialog.getByLabel('Date').fill(date);
    await dialog.getByRole('spinbutton', { name: /^Score/ }).fill(score);
    await dialog.getByRole('button', { name: 'Add assessment' }).click();
    return dialog;
  };

  const dialog = await add('50', '2026-06-01', 'First quiz');
  await expect(dialog.getByRole('alert')).toContainText('must not exceed maximumScore');
  await dialog.getByRole('spinbutton', { name: /^Score/ }).fill('20');
  await dialog.getByRole('button', { name: 'Add assessment' }).click();
  await expectMessage(page, 'First quiz added.');
  await add('30', '2026-06-21', 'Second quiz');
  await expectMessage(page, 'Second quiz added.');

  await page.getByRole('combobox', { name: 'Subject' }).first().selectOption('Biology');
  await page.getByRole('checkbox', { name: 'Select First quiz' }).check();
  await page.getByRole('checkbox', { name: 'Select Second quiz' }).check();
  await page.getByRole('button', { name: 'Compare selected' }).click();
  await expect(figure(page, 'First quiz')).toHaveText('50%');
  await expect(figure(page, 'Second quiz')).toHaveText('75%');
  await expect(figure(page, 'Change over 20 days')).toHaveText('+25');

  const remove = page.getByRole('button', { name: 'Delete First quiz' });
  await answerConfirm(page, false, () => remove.click());
  await expect(remove).toBeVisible();
  await answerConfirm(page, true, () => remove.click());
  await expectMessage(page, 'First quiz deleted.');
  await expect(remove).toHaveCount(0);
});

test('everything can be exported, deleted and imported again', async ({ page }) => {
  await open(page, 'overview');
  const summary = await page.locator('.page-header p').textContent();
  const performance = await page.locator('.hero-value').textContent();

  await open(page, 'settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export everything as JSON' }).click();
  const exported = await readFile(await (await download).path(), 'utf8');

  await deleteEverything(page);
  await page.reload(); // the sample must not come back by itself
  for (const path of ['subjects', 'topics', 'history', 'priorities', 'planner', 'overview']) {
    await open(page, path);
  }
  await expect(page.getByText('There are no assessments yet')).toBeVisible();

  await importFile(page, 'openstudy-export.json', exported);
  await open(page, 'overview');
  await expect(page.locator('.page-header p')).toHaveText(summary!);
  await expect(page.locator('.hero-value')).toHaveText(performance!);
});

// Use a known assessment to verify the exported report.
test('the full report can be exported as JSON', async ({ page }) => {
  await deleteEverything(page);
  await importFile(page, 'results.csv', `${HEADER}\nHistory,Reformation,20,50,2026-06-30,test`);

  await open(page, 'settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export full report as JSON' }).click();

  const file = await download;
  expect(file.suggestedFilename()).toBe('openstudy-report.json');

  const report: unknown = JSON.parse(await readFile(await file.path(), 'utf8'));

  expect(report).toMatchObject({
    overall: { assessmentCount: 1 },
    assessmentHistory: [{ assessedAt: '2026-06-30' }],
  });
});
