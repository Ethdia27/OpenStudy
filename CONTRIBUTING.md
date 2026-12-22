# Contributing

Thank you for helping. Bug reports, documentation, test cases and code are all useful, and so is telling us what confused you.

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md). Report security problems [privately](SECURITY.md), not in an issue.

**Never include real student data** in an issue, test, example or screenshot, even if names are removed. Invent the data.

## Set up

You need Node.js 22.13 or later and [pnpm](https://pnpm.io/installation) 10. You do not need a database.

```bash
git clone https://github.com/Ethdia27/OpenStudy.git
```

```bash
cd OpenStudy && pnpm install && pnpm build:packages
```

```bash
pnpm test
```

| Command                 | What it does                                             |
| ----------------------- | -------------------------------------------------------- |
| `pnpm demo`             | Runs the dashboard, using the packages' source code      |
| `pnpm test:unit`        | Tests of the libraries                                   |
| `pnpm test:integration` | Tests of the API and the SDK                             |
| `pnpm test:demo`        | Tests of the dashboard in a browser                      |
| `pnpm typecheck`        | Checks types                                             |
| `pnpm lint`             | Checks style. `pnpm format` fixes formatting.            |
| `pnpm examples`         | Runs the examples                                        |
| `pnpm test:package`     | Packs the packages and installs them in an empty project |
| `pnpm openapi`          | Updates `docs/openapi.json` after a change to the API    |

The integration tests use PGlite, a PostgreSQL that runs inside the test process. To use a real server, set `TEST_DATABASE_URL`. The tests create and delete their own databases there.

The dashboard tests need a browser. Install it once:

```bash
pnpm --filter @openstudy/demo exec playwright install chromium
```

[Architecture](docs/architecture.md) explains how the parts fit together.

## Find something to do

[Good first issues](docs/good-first-issues.md) lists small tasks with a clear end. Ask questions in [Discussions](https://github.com/Ethdia27/OpenStudy/discussions). For anything larger, open an issue first, so that nobody writes code that cannot be merged.

## Make a change

1. Create a branch from `main`.
2. Make the change, with tests. A bug fix needs a test that fails without it.
3. Run `pnpm typecheck && pnpm lint && pnpm test`.
4. If it affects people who use the packages, run `pnpm changeset` and describe the change in a sentence.
5. Open a pull request. Say what changes and why.

### Changes to calculations

Figures from OpenStudy may influence how a student spends their time, so these need extra care:

- Explain the reasoning, with a source if there is one.
- Give a worked example that can be checked by hand, and use it as a test.
- Update [the methodology](docs/analytics-methodology.md) or [the revision algorithm](docs/revision-algorithm.md).
- Keep the calculation deterministic: no clock, no randomness, no locale.
- Keep the explanation that goes with the figure accurate.

### Style

- Keep the libraries free of dependencies other than Zod.
- Validate at the edges with the schemas, and trust the types inside.
- Comment on why, not what.
- Never log or put into an error message anything about a student.

## Licence

Contributions are under the [MIT licence](LICENSE).
