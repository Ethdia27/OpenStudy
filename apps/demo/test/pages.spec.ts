import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures.js';

const PAGES = [
  'Overview',
  'Subjects',
  'Topic performance',
  'Assessment history',
  'Revision priorities',
  'Revision planner',
  'Import data',
  'Settings',
];

const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });

test('every page opens from the menu', async ({ page }) => {
  await page.goto('./');
  for (const name of PAGES) {
    const link = page.getByRole('navigation').getByRole('link', { name });
    await link.click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'page');
  }
});

test('the menu works on a small screen, and no page scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  for (const name of PAGES) {
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('navigation').getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByRole('navigation')).toBeHidden();
    if (name === 'Revision priorities') {
      await page.locator('summary').first().click();
      await expect(page.locator('.factor-table').first()).toBeVisible();
    }
    await expect.poll(() => sidewaysOverflow(page), name).toBe(0);
  }
});

test('a topic is reached through its subject', async ({ page }) => {
  await open(page, 'subjects');
  await page.getByRole('link', { name: /^Chemistry/ }).click();
  await page.getByRole('main').getByRole('link', { name: 'Kinetics' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kinetics' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'How weighted performance was calculated' }),
  ).toBeVisible();
});

test('addresses that lead nowhere are explained', async ({ page }) => {
  await open(page, 'subjects/Alchemy');
  await expect(page.getByRole('heading', { name: 'Subject not found' })).toBeVisible();
  await open(page, 'topics/Chemistry/Transmutation');
  await expect(page.getByRole('heading', { name: 'Topic not found' })).toBeVisible();
  await open(page, 'subjects/%E0%A4%A'); // not valid percent-encoding
});

test('the chart can be read with the keyboard and as a table', async ({ page }) => {
  await open(page, 'overview');
  const chart = page.getByRole('img', { name: /^Performance over time/ });
  for (const name of ['Chemistry', 'English Literature', 'History', 'Mathematics', 'Physics']) {
    await expect(chart.getByText(name, { exact: true })).toBeVisible();
  }
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.tooltip')).toContainText('%');
  await page.getByRole('button', { name: 'Show table' }).click();
  await expect(page.locator('.chart-table tbody tr').first()).toBeVisible();
});

test('the chosen theme is remembered', async ({ page }) => {
  await open(page, 'overview');
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Light theme' })).toBeVisible();
});
