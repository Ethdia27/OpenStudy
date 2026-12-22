# Releasing

For maintainers. **Nothing is published automatically.** A release needs a maintainer to start the workflow and a reviewer to approve it.

## Set up once

1. Own the `@openstudy` organisation on npm. If the name is not available, rename the packages.
2. Create a granular npm token that can only publish to that scope.
3. On GitHub, open **Settings → Environments** and create an environment called `npm`. Add yourself under **Required reviewers**, and add the token as the secret `NPM_TOKEN`.
4. Make the repository public. npm provenance, which shows that a package was built from this source, does not work with private repositories.

Without the environment's required reviewers, the workflow would run without asking for approval. Check this before the first release.

## Versions

The published packages share one version and follow [semantic versioning](https://semver.org). Before 1.0, a minor version may contain breaking changes.

Changes to these count as breaking:

- the exports and types of a package
- the REST API
- the report and export formats
- default settings or formulas that change figures for the same data

## Make a release

1. Pull requests that affect users include a changeset, made with `pnpm changeset`.
2. Run `pnpm version-packages` on a branch. It updates versions and package changelogs. For the first release, skip this step: the version is already 0.1.0.
3. Update [CHANGELOG.md](../CHANGELOG.md) and merge the branch.
4. On GitHub, open **Actions → Release → Run workflow**, and type the version to confirm it.
5. Approve the deployment when asked. The workflow runs all checks, publishes, and creates a GitHub release.
