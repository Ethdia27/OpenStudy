// Packs the publishable packages, installs them in an empty project the way another
// developer would, and runs the README's quick start against them. Publishes nothing.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const directory = mkdtempSync(join(tmpdir(), 'openstudy-packages-'));
const run = (command, args, cwd, stdio = 'inherit') =>
  execFileSync(command, args, { cwd, stdio, encoding: 'utf8' });

try {
  const manifests = readdirSync(join(root, 'packages')).map((name) => ({
    path: join(root, 'packages', name),
    ...JSON.parse(readFileSync(join(root, 'packages', name, 'package.json'), 'utf8')),
  }));
  const packages = manifests.filter((manifest) => !manifest.private);

  const files = {};
  for (const { name, path } of packages) {
    const { filename, files: contents } = JSON.parse(
      run('pnpm', ['pack', '--json', '--pack-destination', directory], path, 'pipe'),
    );
    files[name] = `file:${resolve(directory, filename)}`;
    const paths = contents.map((file) => file.path);
    for (const required of ['README.md', 'LICENSE', 'dist/index.js', 'dist/index.d.ts']) {
      if (!paths.includes(required)) throw new Error(`${name} does not include ${required}.`);
    }
    const unwanted = paths.filter((path) => /(^|\/)test\/|\.env|tsbuildinfo/.test(path));
    if (unwanted.length > 0) throw new Error(`${name} includes ${unwanted.join(', ')}.`);
    console.log(`${name}: ${paths.length} files`);
  }

  const app = {
    name: 'consumer',
    private: true,
    type: 'module',
    dependencies: files,
    // The packages depend on each other; use the packed ones for that too.
    overrides: files,
  };
  writeFileSync(join(directory, 'package.json'), JSON.stringify(app));

  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const quickStart = /<!-- quick-start -->\s*```ts\n([\s\S]*?)```/.exec(readme)?.[1];
  if (!quickStart) throw new Error('README.md has no quick start to run.');
  writeFileSync(join(directory, 'quick-start.ts'), quickStart);
  writeFileSync(join(directory, 'quick-start.mjs'), quickStart);
  writeFileSync(
    join(directory, 'entry-points.mjs'),
    `import { JsonFileStorage } from '@openstudy/core/node';
import { createSampleData } from '@openstudy/core/sample-data';
import { OpenStudyClient } from '@openstudy/sdk';
import { assessmentInputSchema } from '@openstudy/schemas';
import { calculateStudentProgress } from '@openstudy/analytics';
import { prioritiseRevision } from '@openstudy/revision';
const all = [JsonFileStorage, createSampleData, OpenStudyClient, assessmentInputSchema, calculateStudentProgress, prioritiseRevision];
if (all.some((item) => item === undefined)) throw new Error('An export is missing.');
`,
  );
  writeFileSync(
    join(directory, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        module: 'NodeNext',
        target: 'ES2022',
        strict: true,
        noEmit: true,
        // Check the published declarations as well as the code that uses them.
        skipLibCheck: false,
        types: [],
        lib: ['ES2022', 'DOM'],
      },
      files: ['quick-start.ts'],
    }),
  );

  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], directory);
  run('node', ['entry-points.mjs'], directory);
  run('node', [join(root, 'node_modules/typescript/bin/tsc'), '-p', directory], directory);
  console.log('\nOutput of the README quick start:');
  run('node', ['quick-start.mjs'], directory);
  console.log('\nThe packed packages install, type-check and run.');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
