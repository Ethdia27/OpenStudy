# Architecture

## Packages

```mermaid
flowchart TD
  schemas["schemas<br/>types and validation"] --> analytics["analytics<br/>pure calculations"]
  analytics --> revision["revision<br/>priorities and plans"]
  revision --> core["core<br/>engine, imports, reports, storage interface"]
  core --> api["api<br/>REST over PostgreSQL"]
  core --> demo["demo<br/>dashboard in the browser"]
  schemas --> sdk["sdk<br/>typed API client"]
  sdk -. HTTP .-> api
```

Dependencies only point one way, and each package can be used without those that depend on it.

- **schemas** defines every input and output once, with Zod. Types, validation, the API contract and OpenAPI all come from it.
- **analytics** and **revision** are pure functions. They read no clock, make no random choices and do no input or output, which makes them easy to test and reproduce.
- **core** adds what an application needs around them: validation, duplicate detection, storage, imports, reports and the current date.
- **api** runs `core` with a PostgreSQL storage adapter. It adds accounts, authorisation and HTTP, and contains no analytics.
- **sdk** knows only HTTP and the types.

## Decisions

**Local first.** The engine works with no server because most of its users will embed it. The API is one application of the engine, not the other way round.

**Analytics on request.** Figures are calculated when asked for and never stored, so they cannot be out of date and changing a setting needs no migration. A student has hundreds of assessments, not millions, so this is fast enough. If that stops being true, caching belongs in the API.

**Storage as a small interface.** [`StorageAdapter`](../packages/core/src/storage.ts) covers simple reads and writes for one student. Everything that needs judgement stays in the engine, so adapters are easy to write.

**Explanations are data.** Results carry their evidence and the reasons behind them. An interface can show why without repeating the calculation.

**Calendar days, not instants.** Education runs on dates. An exam sat on 22 June stays on 22 June in every time zone, and "today" is always an explicit input to the calculations.

**Ownership is checked in one place.** Every API route obtains a student through [`StudentAccess`](../packages/api/src/context.ts), which answers "not found" for anyone else's records.

**ES modules only.** One format keeps the packages small and avoids the problems of shipping two.

## Repository

```
packages/      The libraries and the API, each with src/ and test/
apps/demo/     The dashboard (React and Vite, with charts drawn as SVG)
examples/      Small programs that use the packages as an outside project would
docs/          Documentation, and the generated openapi.json
scripts/       Checks used by continuous integration
```

## Testing

| What               | How                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| Libraries          | Unit tests with fixed dates and hand-checked figures                                                |
| API                | Integration tests against PGlite (PostgreSQL in the test process) and a real server                 |
| SDK                | Against the real API, over HTTP                                                                     |
| OpenAPI            | A test fails if `docs/openapi.json` differs from the code                                           |
| Dashboard          | In Chromium, against the built site: every page, imports, planning, exports and accessibility rules |
| Published packages | Packed, installed in an empty project and used to run the README's quick start                      |
