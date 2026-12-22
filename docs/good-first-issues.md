# Good first issues

Small, self-contained tasks for a first contribution. Each says where to start and how to tell that it is finished. To take one, open an issue or say so in an existing one, so that two people do not do the same work. If you are unsure where to begin, ask in [Discussions](https://github.com/Ethdia27/OpenStudy/discussions).

[CONTRIBUTING.md](../CONTRIBUTING.md) explains the setup.

## No TypeScript needed

1. **Add a qualification.** `QUALIFICATIONS` in `packages/schemas/src/education.ts` misses many systems. Add one you know, with its official name. Finished when the schema tests pass.
2. **Test the quick start.** Follow the README on a machine that has never seen the project, and report or fix anything that was unclear.
3. **Write an example file.** Export results from a tool you use, replace them with invented data and note which columns are not recognised.

## Small code changes

4. **Accept more column names.** Add common headings to `COLUMN_NAMES` in `packages/core/src/importing.ts`, with a test in `packages/core/test/importing.test.ts`.
5. **Show dates in explanations in a friendlier way in the demo.** Explanations contain dates such as 2026-06-22. The rest of the demo writes 22 Jun 2026.
6. **Print the revision plan.** Add print styles for the planner to `apps/demo/src/styles.css`.
7. **Export the report.** Add a button to the demo's settings that downloads `generateReport()` as JSON.
8. **Remember filters.** Keep the chosen subject when moving between pages of the demo.

## Larger, but well defined

9. **An IndexedDB storage adapter.** Implement `StorageAdapter`. Use `MemoryStorage` as a model and `packages/api/test/storage.test.ts` as a list of cases to test.
10. **Test the demo in more browsers.** The tests in `apps/demo/test` only use Chromium. Add Firefox and WebKit to `playwright.config.ts`, and fix what they find.
11. **An example in another language.** Call the REST API from Python, using `docs/openapi.json`.
12. **iCalendar export.** Turn a `RevisionPlan` into an `.ics` file. A pure function in `packages/revision`, with tests.
