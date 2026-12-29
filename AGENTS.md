# OPM Studio: notes for agents

OPM Studio transforms XML with the Open Processing Model entirely in the browser: it runs the `opm` Python wheel under Pyodide, with no server-side code. The UI is plain TypeScript and DOM (no framework), bundled with esbuild; only the visual ODD editor uses Lit. User documentation is in `docs/` (VitePress); setup is in README.md.

## Commands

    npm run dev       # bundle and serve http://localhost:8000, rebuilding on change
    npm run check     # type check app and tests; run after every change
    npm test          # unit tests, then every output mode headless under Pyodide

`npm test` needs the opm wheel in `dist/` (see README.md). The Pyodide part is slow (a minute or more).

## Conventions

- Panes never call each other. An action in `src/actions.ts` changes `state` and emits what changed (`project`, `files`, `config`, `edit`, `file`, `source`, `sync`, `schema`, `docs`); each pane subscribes in its `init…()` function.
- DOM helpers are in `src/ui/dom.ts`: `$(id)` gets an element by id, `el(tag, props)` creates one. Static markup lives in `index.html`, styles in `style.css`.
- Tooltips are markup only: `data-tip` (and optionally `data-tip-title`) on any element; `src/ui/tip.ts` shows them. Icon buttons carry an `aria-label`.
- Comments explain why, not what.
- The guided tour (`src/ui/tour.ts`) points at elements by selector: when markup changes, check its steps still find their targets.
- The hands-on walkthrough (`src/ui/walkthrough.ts`, with its checks and edits in `src/project/workshop.ts`) relies on opm's TEI sample, which leaves the name Helene Moser without markup, and on the `persName` models of opm's default ODD. `tests/unit/workshop.test.ts` fails when a new wheel changes either. The tutorial in `docs/tutorials/first-project.md` follows the same steps: keep the two in line.

## Code layout

    src/main.ts       boot: wire the panes, load Python and opm, reopen the last project
    src/state.ts      shared state and the event bus
    src/actions.ts    state changes several panes care about
    src/config.ts     output modes, CDN URLs, the wheel name
    src/runtime/      Pyodide loading, glue.py and its wrappers (opm.ts), the workers
    src/project/      project files, opm.toml, zip, IndexedDB, autosave, folder sync
    src/odd/          ODD parsing and text edits behind the visual ODD editor
    src/ui/           one module per pane or widget; src/ui/odd/ is the visual ODD editor
    tests/unit/       node:test tests for the pure modules
    tests/node/       headless Pyodide runs of the wheel

## Things that are not obvious

- Website previews (the `chunk` mode, and web or print previews whose template links assets) are not project files: the pages go to Cache Storage under `preview/<run>/` (`src/ui/previews/site.ts`) and `sw.js` serves them to the preview frame.
- XML validation and completion run in a Web Worker (`src/runtime/validator.ts`), using the editor-independent parts of `@teipublisher/oddity-language-server`. `src/ui/xmlSchema.ts` decides which schema a document gets. For TEI documents that may be one compiled from the project's ODD (`src/runtime/oddSchema.ts`), which is kept in memory and never written to the project.
- The ODD editor's Document button runs `opm odd document` in a second worker with its own Pyodide (`src/runtime/docworker.ts`), which also compiles the project's ODD to a schema. Both need `dist/p5all.xml.gz`, which README.md says how to fetch.
