# Releasing

For maintainers. **Nothing is published automatically.** A release needs a maintainer to start the workflow and a reviewer to approve it.

## Set up once

1. Own the `@openstudy` organisation on npm. The maintainer does.
2. On GitHub, open **Settings → Environments** and create an environment called `npm`. Add yourself under **Required reviewers**. Leave **Prevent self-review** off if you are the only maintainer.

The workflow stops at once if the environment has no required reviewers, because GitHub would then publish without asking anyone.

## Let the workflow publish

The workflow uses npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers): npm recognises the workflow itself, so there is no token to store or leak. Version 0.1.0 was published with a token, because a package must exist before this can be set up. The next release will be the first to use it.

**Do this on the day of that release.** A new trusted publisher expires unless it publishes within 2 days.

For each package (`schemas`, `analytics`, `revision`, `core` and `sdk`), open its settings on npm and add a **Trusted Publisher** for GitHub Actions:

| Field                | Value                                       |
| -------------------- | ------------------------------------------- |
| Organization or user | `Ethdia27`                                  |
| Repository           | `OpenStudy`                                 |
| Workflow filename    | `release.yml`                               |
| Environment name     | `npm`                                       |
| Allowed actions      | also allow direct publishing, `npm publish` |

A package that is new to npm cannot be published this way. Its first version needs a token or a maintainer's own login.

Keep the repository public. npm provenance, which shows that a package was built from this source, does not work with private ones.

## Versions

The published packages share one version and follow [semantic versioning](https://semver.org). Before 1.0, a minor version may contain breaking changes.

Changes to these count as breaking:

- the exports and types of a package
- the REST API
- the report and export formats
- default settings or formulas that change figures for the same data

## Make a release

1. Pull requests that affect users include a changeset, made with `pnpm changeset`.
2. Run `pnpm version-packages` on a branch. It updates versions and package changelogs.
3. Update [CHANGELOG.md](../CHANGELOG.md) and merge the branch.
4. On GitHub, open **Actions → Release → Run workflow**, and type the version to confirm it.
5. Approve the deployment when asked. The workflow runs all checks, publishes, and creates a GitHub release.
