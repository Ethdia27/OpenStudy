import AxeBuilder from '@axe-core/playwright';
import { expect, open, test } from './fixtures.js';

const PATHS = [
  'overview',
  'subjects',
  'subjects/Chemistry',
  'topics',
  'topics/Chemistry/Kinetics',
  'subjects/English%20Literature',
  'history',
  'priorities',
  'planner',
  'import',
  'settings',
];

// Automated rules find only some problems. They do not replace an accessibility audit.
for (const colorScheme of ['light', 'dark'] as const) {
  test(`pages follow the WCAG rules that can be checked (${colorScheme})`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    for (const path of PATHS) {
      await open(page, path);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const found = violations.flatMap(({ id, nodes }) =>
        nodes.map((node) => `${id}: ${node.target.join(' ')}`),
      );
      expect.soft(found, path).toEqual([]);
    }
  });
}
