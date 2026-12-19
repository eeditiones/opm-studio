# OPM Studio

Transform XML with the Open Processing Model, entirely in the browser.

- App: https://studio.e-editiones.org/
- Documentation: https://studio.e-editiones.org/docs/

## Building and running locally

OPM Studio runs the `opm` wheel under Pyodide, so it needs a checkout of [open-processing-model](https://github.com/eeditiones/open-processing-model) beside this one to build the wheel from.

    uv build --wheel ../open-processing-model -o dist     # the opm wheel the page installs
    npm install
    npm run dev       # bundles src/ into dist/app.js on every change and serves http://localhost:8000

The ODD editor's Document button also needs the TEI source, which the browser cannot fetch from GitHub. Download it once:

    curl -sSfL -o dist/p5all.xml.gz https://github.com/eeditiones/open-processing-model/releases/download/tei-data/p5all.xml.gz

For deployment:

    npm run build     # minified bundle

Every push to `main` deploys the app and the documentation to GitHub Pages (`.github/workflows/pages.yml`). The workflow builds the opm wheel from `eeditiones/open-processing-model` (`main` by default; run it by hand to pick another ref) and fails if the wheel's name differs from `WHEEL` in `src/config.ts`.

## Testing

    npm run check     # type check
    npm test          # unit tests, then every output mode headless under Pyodide in Node

The tests read the ODDs and examples they need from the wheel in `dist/`, so build it first.

## Documentation

The documentation site in `docs/` is built with VitePress.

    cd docs && npm install
    npm run dev       # serves the docs with live reload

## License

Copyright (C) 2026 e-editiones

OPM Studio is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See [LICENSE](LICENSE).

The default schemas, which come with oddity-language-server, are the TEI, DocBook and JATS schemas and stay under their terms; see its `schema/README.md`.

The opm logo is a trademark of its owners and is not covered by this licence.
