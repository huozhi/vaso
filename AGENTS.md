# vaso

Liquid glass for React. Source in `src/` (`src/core/` is the framework-free engine, `src/index.tsx` the React
binding), the demo site in `site/`, docs for users in `README.md`, `site/public/llms.txt` and `skills/vaso/`.

- `pnpm dev`: builds `dist/`, rebuilds on change, serves the site on http://localhost:3000
- `pnpm build`: the package only

## Checking changes

`pnpm test` builds the package and runs `test/` with Playwright in Chromium and WebKit (once:
`pnpm exec playwright install`). `pnpm test layouts --project webkit` runs a part of it. CI runs WebKit on every PR, and
Chromium on `main`.

- `behavior.spec.mjs`, `server.spec.mjs`: what the API promises
- `memory.spec.mjs`: detached elements and group maps when loading falls behind
- `layouts.spec.mjs`: glass over about 50 kinds of pages, each against a picture of itself. When a page looks wrong through
  the glass, add how it's built here first
- `random.spec.mjs`: the same with made up pages, to find what nobody thought of

A bug that isn't fixed yet is marked with `test.fail()` (`known` and `KNOWN` in the last two). Its test runs, is expected to
fail, and complains once it passes: take the mark out with the fix.

Scripts for what needs a person or the site live in `validation/` (see its README). With the site running:

- `node site/public/spec.mjs http://localhost:3000/spec`: the liquid glass spec at `/spec`, rules and test in one file
- `node validation/smoke.mjs`: every demo loads, renders and reports no problems
- `node validation/search.mjs`: merging glass end to end
- `node validation/compare.mjs --demo "<title>"`: the same demo across browsers
- `node validation/ab.mjs --base <url> --head <url>`: regressions against another build

Chromium refracts the real backdrop; Safari and Firefox refract a copy of it (`src/core/backdrop-copy.ts`). A change
to glass rendering needs checking on both paths: the default modes cover both, and `--modes webkit` runs the real
Safari engine. `validation/probe.js` pasted into a browser console reports what vaso built on that page.
