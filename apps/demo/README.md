# OpenStudy demo

A dashboard that runs [`@openstudy/core`](../../packages/core) in the browser. Run it from the root of the repository:

```bash
pnpm demo
```

- Every figure comes from the engine. The sample records are synthetic, and are created by `@openstudy/core/sample-data`.
- Records are kept in the browser's local storage. There is no server.
- `src/study.tsx` is the only place that changes data, and `src/storage.ts` sets up the engine. Start there to see how an application uses it.
- Charts are plain SVG, in `src/components/charts.tsx`. Each has keyboard access and a table view.

`pnpm test:demo` tests the built site in Chromium. See [Contributing](../../CONTRIBUTING.md#set-up) for how to install the browser.

`pnpm --filter @openstudy/demo build` writes a static site to `dist/` that works from any folder on any web server. The [Demo workflow](../../.github/workflows/demo.yml) publishes it to [GitHub Pages](https://ethdia27.github.io/OpenStudy/) after each change to `main`.
