// ── background worker: `opm odd document`, `opm chunk <folder>` and `opm odd compile` in a Pyodide of its own ──
// A TEI customization takes the better part of a minute, and chunking a whole
// collection can too; run on the page they would freeze the editor, so they
// run here and report progress as they go.
import type { PyodideAPI } from 'pyodide';
import { createRuntime } from './pyodide.ts';
import type { ProjectFiles } from '../project/zip.ts';

/** From the page: document `odd`, compile the ODD `schema` to RELAX NG, or chunk the XML files directly in `folder` ('' for the project folder); `tei` is the TEI schema, once asked for. */
export type DocRequest = { files: ProjectFiles; odd: string; tei?: Uint8Array } | { files: ProjectFiles; schema: string; tei?: Uint8Array } | { files: ProjectFiles; folder: string };
export type DocMessage =
  | { type: 'progress'; label: string; done: number; total: number }
  | { type: 'needTei' }
  | { type: 'done'; files: Record<string, Uint8Array>; landing: string }
  | { type: 'schema'; rng: string }
  | { type: 'error'; message: string };

const ROOT = '/project', OUT = '/tmp/odd-docs', CHUNKS = '/tmp/opm-collection';
let runtime: Promise<PyodideAPI> | null = null;
const post = (m: DocMessage, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = async ({ data }: MessageEvent<DocRequest>) => {
  try {
    // one line for all of the start: its steps (Python, packages, opm) mean nothing to the user here,
    // and the bytes come from the service worker's cache, so a filling bar would read as a second download
    let told = false;
    runtime ??= createRuntime(() => {
      if (!told) post({ type: 'progress', label: 'Getting the background builder ready (first run only)…', done: 0, total: 0 });
      told = true;
    });
    const py = await runtime;
    if ('tei' in data && data.tei) py.globals.get('install_tei')(data.tei);
    py.globals.get('reset_dir')(ROOT);
    for (const [p, v] of Object.entries(data.files)) {
      py.FS.mkdirTree((ROOT + '/' + p).replace(/\/[^/]*$/, ''));
      py.FS.writeFile(ROOT + '/' + p, v);
    }
    if ('schema' in data) {
      const s = JSON.parse(py.globals.get('odd_rng')(ROOT, data.schema));
      post(s.needTei ? { type: 'needTei' } : s.error ? { type: 'error', message: s.error } : { type: 'schema', rng: s.rng });
      return;
    }
    let r, out;
    if ('folder' in data) {
      out = CHUNKS;
      const progress = (doc: number, docs: number, name: string, done: number, total: number) =>
        post({ type: 'progress', label: `Chunking ${name} · document ${doc} of ${docs}` + (total > 0 ? ` · page ${done} of ${total}` : ''), done: doc - 1, total: docs });
      r = JSON.parse(py.globals.get('chunk_collection')(ROOT, data.folder, out, progress));
    } else {
      out = OUT;
      const progress = (done: number, total: number, label: string) => post({ type: 'progress', label: 'Writing ' + label, done, total });
      r = JSON.parse(py.globals.get('document_odd')(ROOT, data.odd, out, progress));
      if (r.needTei) { post({ type: 'needTei' }); return; }
    }
    const files: Record<string, Uint8Array> = {};
    for (const p of r.files as string[]) files[p] = py.FS.readFile(out + '/' + p);
    post({ type: 'done', files, landing: r.landing }, Object.values(files).map(f => f.buffer as ArrayBuffer));
  } catch (err) {
    post({ type: 'error', message: String(err) });
  }
};
