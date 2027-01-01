// Typst source → PDF in the browser. The compiler (≈9 MB compressed) is only
// fetched the first time a PDF is shown.
import { TYPST } from '../../config.ts';
import { readImage } from './imageFiles.ts';
import { imageHrefs } from './images.ts';

interface TypstSnippet {
  setCompilerInitOptions(opts: { getModule: () => string }): void;
  resetShadow(): Promise<void>;
  mapShadow(path: string, content: Uint8Array): Promise<void>;
  addSource(path: string, content: string): Promise<void>;
  pdf(opts: { mainFilePath: string; root?: string }): Promise<Uint8Array>;
}
// The all-in-one bundle installs itself as a global rather than exporting.
declare const $typst: TypstSnippet;

let typstReady: Promise<TypstSnippet> | null = null;
let compiled = false;

function loadTypst(): Promise<TypstSnippet> {
  typstReady ??= import(TYPST + 'typst.ts@0.7.0/dist/esm/contrib/all-in-one-lite.bundle.js').then(() => {
    $typst.setCompilerInitOptions({ getModule: () => TYPST + 'typst-ts-web-compiler@0.7.0/pkg/typst_ts_web_compiler_bg.wasm' });
    return $typst;
  }).catch(e => { typstReady = null; throw e; });
  return typstReady;
}

/** Whether a PDF has been compiled in this session, i.e. the compiler is no longer downloaded first. */
export const typstLoaded = () => compiled;

/**
 * Compile typst source to PDF. The compiler sees no project files, so the images
 * the source references are handed over as shadow files at the paths the source
 * points to; the main file sits at a known path, so those relative references
 * resolve against the root.
 */
export async function compilePdf(source: string): Promise<Uint8Array> {
  const t = await loadTypst();
  await t.resetShadow();
  for (const href of imageHrefs(source, 'typst')) {
    const bytes = readImage(href);
    if (bytes) await t.mapShadow('/' + href, bytes);
  }
  await t.addSource('/main.typ', source);
  const pdf = await t.pdf({ mainFilePath: '/main.typ', root: '/' });
  compiled = true;
  return pdf;
}
