# Releasing

For maintainers. **Nothing is published automatically.** A release needs a maintainer to start the workflow and a reviewer to approve it.

## Set up once

1. Own the `@openstudy` organisation on npm. The maintainer does.
2. On npm, create a granular access token with these settings:
   - **Bypass two-factor authentication**: on. A workflow cannot enter a code, so npm refuses to publish without this.
   - **Packages and scopes**: "Read and write (publish and stage)", for the scope `@openstudy` only.
   - **Expiration**: as short as possible, such as 7 days. Whoever holds the token can publish as you.
3. On GitHub, open **Settings → Environments** and create an environment called `npm`. Add yourself under **Required reviewers**, and add the token as the secret `NPM_TOKEN`.

The workflow stops at once if the environment has no required reviewers, because GitHub would then publish without asking anyone. Leave **Prevent self-review** off if you are the only maintainer.

After the first release, delete the token and switch to [trusted publishing](https://docs.npmjs.com/trusted-publishers), which needs no stored secret. It is set up in the settings of each package on npm, so the packages must exist first, and `release.yml` must change with it. npm [plans to stop](https://blog.github.com/changelog/2026-12-14-npm-ending-bypass-2fa-direct-publishing-feb-28-2027-whats-next-ga/) tokens like the one above from publishing directly on 28 February 2027.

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
2. Run `pnpm version-packages` on a branch. It updates versions and package changelogs. For the first release, skip this step: the version is already 0.1.0.
3. Update [CHANGELOG.md](../CHANGELOG.md) and merge the branch.
4. On GitHub, open **Actions → Release → Run workflow**, and type the version to confirm it.
5. Approve the deployment when asked. The workflow runs all checks, publishes, and creates a GitHub release.
