import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Tests run against TypeScript sources, so no build is needed first.
const alias = {
  '@openstudy/core/node': source('./packages/core/src/node.ts'),
  '@openstudy/core/sample-data': source('./packages/core/src/sample-data.ts'),
  '@openstudy/core': source('./packages/core/src/index.ts'),
  '@openstudy/schemas': source('./packages/schemas/src/index.ts'),
  '@openstudy/analytics': source('./packages/analytics/src/index.ts'),
  '@openstudy/revision': source('./packages/revision/src/index.ts'),
  '@openstudy/sdk': source('./packages/sdk/src/index.ts'),
  '@openstudy/api': source('./packages/api/src/index.ts'),
};

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['packages/api/src/{server,cli}.ts', '**/index.ts'],
      thresholds: { lines: 90, functions: 90, statements: 90, branches: 85 },
    },
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'unit',
          include: ['packages/{schemas,analytics,revision,core}/test/**/*.test.ts'],
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'integration',
          include: ['packages/{api,sdk}/test/**/*.test.ts', 'tests/**/*.test.ts'],
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
