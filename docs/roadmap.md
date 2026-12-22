# Roadmap

Plans, not promises. Dates are left out on purpose. To suggest a change, [open an issue](https://github.com/Ethdia27/OpenStudy/issues).

## 0.1: the engine (built, not yet released)

- [x] Schemas, analytics, revision planning and reports
- [x] Imports from CSV and JSON, with preview, row errors and duplicate detection
- [x] Storage in memory, in the browser and in a JSON file
- [x] REST API on PostgreSQL, with API keys, an OpenAPI document and a typed client
- [x] Demo dashboard, with automated browser tests and a [hosted copy](https://ethdia27.github.io/OpenStudy/)
- [x] Examples, documentation, continuous integration and a release workflow
- [ ] First release to npm. This needs the maintainer to own the `@openstudy` scope; see [Releasing](releasing.md).

## 0.2: easier to adopt

- [ ] A correction endpoint for assessments, instead of deleting and recording again
- [ ] Storage adapters for SQLite and IndexedDB
- [ ] Explanations in languages other than English
- [ ] Imports with a column mapping chosen by the user
- [ ] Bring back GitHub's dependency review for pull requests. It was removed because GitHub reports no dependency graph for this repository, probably because it uses the SHA-256 object format. `pnpm audit` still checks every pull request.

## 0.3: ready for schools

- [ ] Class and cohort summaries that do not expose individuals
- [ ] Retention rules that delete old records automatically
- [ ] An audit log of access to records
- [ ] A shared store for rate limits, so the API can run as several instances
- [ ] Topic lists for common specifications, where licences allow it

## 1.0: stable

- [ ] A stable API under semantic versioning, after use in real applications
- [ ] The methodology reviewed by people with expertise in assessment
- [ ] An independent security review
- [ ] An accessibility audit of the dashboard. It was built for keyboard and screen reader use and passes automated checks, but those find only some problems.

## Later

- Validating the mastery estimate, and models such as Bayesian knowledge tracing as an option
- Clients for other languages, generated from the OpenAPI document
- Spaced repetition within topics

## Known limitations

- Mastery, confidence and priorities are documented rules of thumb. They have not been validated with students.
- An assessment can only belong to one subject.
- `JsonFileStorage` suits one process at a time and does not encrypt.
- API keys are for servers. There is no sign-in for students or teachers.
- The rate limiter keeps its counts in memory.

## How success is measured

The goal is that another developer can go from nothing to useful analytics in five minutes. Signs of that are projects that depend on the packages, issues from people who use them, and contributors who return. Downloads and stars are weaker signs, and will never be bought, exchanged or inflated.
