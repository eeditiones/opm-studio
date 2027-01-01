// ── output pane: mode tabs, template menu, transform and result ───────────
import { setMode } from '../actions.ts';
import { EXT, PREVIEW, TEMPLATE_KIND, type Mode } from '../config.ts';
import { base, config, exists, oddPath, projectFiles, readText, snapshot, writeFile } from '../project/fs.ts';
import { vocabularyOf } from '../project/pipeline.ts';
import { setToml, tomlString, unsetToml } from '@teipublisher/oddity-language-server/edit';
import { isText, toZip } from '../project/zip.ts';
import { chunk, convert, imageReferences, pageSite, ready, configHints } from '../runtime/opm.ts';
import { chunkCollection, documentOdd } from '../runtime/docs.ts';
import { excerpt, reportError } from '../runtime/errorReport.ts';
import { py } from '../runtime/pyodide.ts';
import { emit, on, state } from '../state.ts';
import type { EditorView } from 'codemirror';
import { createViewer, type EditorKind } from './codemirror.ts';
import { $, download, el } from './dom.ts';
import { showLine } from './editor.ts';
import { DOWNLOAD, PRINT } from './icons.ts';
import { markdownFrame } from './previews/markdown.ts';
import { compilePdf, typstLoaded } from './previews/pdf.ts';
import { withPagedJs, type PagedMessage } from './previews/print.ts';
import { framePage, publishSite, servedByWorker } from './previews/site.ts';
import { setStatus } from './status.ts';
import { updatePick } from './pick.ts';

/** A folder of pages (chunked output, ODD documentation), served from `base` by the service worker. */
interface Site { files: string[]; landing: string; base: string; read: (p: string) => Uint8Array; zip: string }
interface Result { mode: Mode; name: string; result: string | Uint8Array | Site; images: string[] }
let last: Result | null = null;
/** Bumped by every result shown, so a slow preview (PDF, Markdown) cannot overwrite a newer one. */
let seq = 0;
/** Where the reader was before an error replaced the preview: the file's key, its source scroll and page offset. */
let saved: { key: string; scroll: ReturnType<EditorView['scrollSnapshot']> | null; y: number } | null = null;
/** The chunk page open before an error replaced the site. */
let savedPage = '';

// ── transform ─────────────────────────────────────────────────────────────
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false, again = false, queued = false;

/** Transform after a pause in typing. */
const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 600); };
/** Transform once, however many changes asked for it in the same turn. */
function requestRun(): void {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; void run(); });
}

async function run(): Promise<void> {
  clearTimeout(timer);
  if (!ready() || !state.project || state.docs) return;
  if (!state.xml) {
    last = null; hideDownload();
    showError('Upload one, or add a file under data/.', 'This project has no XML source yet');
    setStatus('No XML source', 'err');
    return;
  }
  if (collecting()) { void showCollection(); return; }
  if (running) { again = true; return; }
  running = true; again = false;
  setStatus('Transforming…', 'busy');
  const cover = busyCover(state.mode === 'chunk' ? 'Chunking the document…' : 'Transforming…',
    state.mode === 'chunk' ? 'Every page of the site is built, with its navigation. Large documents take a while.' : 'The preview is rebuilt after each pause in typing.');
  // let the cover paint: the transform holds the page until it is done
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  const t = performance.now();
  try {
    // the image references are read in the same tick as the convert, so a slower
    // preview (the PDF compiler) cannot pick up a newer run's list
    let result: string | Uint8Array | Site, images: string[] = [];
    if (state.mode === 'chunk') result = await chunkSite();
    else { result = convert(state.dir, state.xml, state.mode); images = imageReferences(); }
    last = { mode: state.mode, name: base(state.xml), result, images };
    // a preview still loading (PDF, paged print) reports its own status when done
    if (!showResult(last)) setStatus('Up to date · ' + Math.round(performance.now() - t) + ' ms');
    showHints(configHints());
  } catch (err) {
    last = null; hideDownload();
    showError(String(err), 'The transformation failed');
    setStatus('Error', 'err');
  }
  cover.remove();
  running = false;
  if (again) void run();
}

/**
 * Lay a dimmed cover over the preview while a transform keeps the page busy: the preview
 * cannot be scrolled or clicked meanwhile. It fades in after a moment, so quick runs do not flicker;
 * the fade and the spinner run without the page, so they show even while it is held.
 */
function busyCover(title: string, hint: string): HTMLElement {
  const out = $('out'), cover = el('div', { className: 'busy-cover' });
  cover.append(loadingBox(title, hint));
  Object.assign(cover.style, { top: out.offsetTop + 'px', height: out.offsetHeight + 'px' });
  out.parentElement!.append(cover);
  return cover;
}

/** Chunk the source outside the project folder, so its pages are not saved or synced as project files. */
async function chunkSite(): Promise<Site> {
  const out = '/tmp/opm-chunks/' + state.project;
  const { files, landing } = chunk(state.dir, state.xml, out);
  const read = (p: string) => py.FS.readFile(out + '/' + p) as Uint8Array;
  return { files, landing, read, zip: base(state.xml).replace(/\.[^.]+$/, '') + '-site.zip', base: await publishSite(files, read) };
}

/** A progress note for a site built in the worker; the bar shows once there is a count. */
function progressBox(title: string, hint: string): (text: string, done: number, total: number) => void {
  // no indeterminate bar: an animated <progress> makes the page lag; show it only once there is a count
  const label = el('div', { textContent: 'Starting…' }), bar = el('progress', { hidden: true });
  const box = el('div', { className: 'docs-progress' });
  box.append(el('span', { className: 'spinner' }), el('strong', { textContent: title }), label, bar, el('p', { className: 'hint', textContent: hint }));
  $('out').append(box);
  return (text, done, total) => {
    label.textContent = text;
    bar.hidden = total <= 0;
    if (total > 0) { bar.max = total; bar.value = done; }
  };
}

// ── chunked collection: every XML file in the source's folder, built on request in the worker ──
/** The folder whose XML files a collection run chunks: the one holding the source, '' for the project folder. */
const folderOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/')));
const collecting = () => !state.docs && state.mode === 'chunk' && state.scope === 'collection';
/** The last collection built: its site, or why it failed; stale once files were edited after it was started. */
let coll: { folder: string; files: Record<string, Uint8Array>; landing: string; error: string; stale: boolean } | null = null;
/** The `seq` of the collection result on screen, so events that change nothing do not reload it. */
let collShown = -1;
let building = false, rebuildAfter = false, editedWhileBuilding = false;

/** Show the collection already built for the source's folder, else build it. */
async function showCollection(): Promise<void> {
  const folder = folderOf(state.xml);
  if (building) return;
  if (!coll || coll.folder !== folder) { void buildCollection(); return; }
  if (collShown === seq) return;
  viewer?.destroy(); viewer = null; last = null;
  if (coll.error) { showError(coll.error, 'Could not chunk the collection'); collShown = seq; setStatus('Error', 'err'); return; }
  const my = ++seq, c = coll;
  try {
    // republished: any other preview since has dropped this one's files from the cache
    const s = collSite(c, await publishSite(Object.keys(c.files), p => c.files[p]));
    if (my === seq && collecting() && coll === c) { showSite(s); collShown = seq; setStatus(c.stale ? 'Collection out of date: rebuild to include your edits' : 'Up to date'); }
  } catch (err) {
    if (my === seq) { showError(String(err)); collShown = seq; }
  }
}

const collSite = (c: NonNullable<typeof coll>, base: string): Site => ({
  files: Object.keys(c.files), landing: c.landing, read: p => c.files[p], base,
  zip: (c.folder.split('/').pop() || state.project || 'collection') + '-site.zip',
});

async function buildCollection(): Promise<void> {
  if (building) { rebuildAfter = true; return; }
  building = true; rebuildAfter = false; editedWhileBuilding = false;
  const folder = folderOf(state.xml), where = folder ? folder + '/' : 'the project folder';
  const keep = (site && framePage(site.frame, site.base)) || '';
  viewer?.destroy(); viewer = null; last = null;
  clearOut(); hideDownload(); updateCollBar();
  const my = seq;
  const update = progressBox('Chunking every XML file in ' + where, 'Each document becomes a folder of pages, listed on an index page. You can keep editing meanwhile.');
  setStatus('Chunking ' + where + '…', 'busy');
  const t = performance.now();
  try {
    const r = await chunkCollection(snapshot(), folder, update);
    const c = coll = { folder, files: r.files, landing: r.landing, error: '', stale: editedWhileBuilding };
    const s = collSite(c, await publishSite(Object.keys(c.files), p => c.files[p]));
    if (my === seq && collecting() && folderOf(state.xml) === folder) {
      showSite(s, keep); collShown = seq;
      const docs = new Set(s.files.filter(f => f.includes('/') && f.endsWith('.html')).map(f => f.split('/')[0])).size;
      setStatus(`Chunked · ${docs} documents · ${s.files.filter(f => f.endsWith('.html')).length} pages · ${Math.round((performance.now() - t) / 1000)} s`);
    }
  } catch (err) {
    coll = { folder, files: {}, landing: '', error: String((err as Error).message ?? err), stale: false };
    if (my === seq && collecting()) { showError(coll.error, 'Could not chunk the collection'); collShown = seq; setStatus('Error', 'err'); }
  }
  building = false;
  updateCollBar();
  // asked for again while running, or the source moved to another folder meanwhile
  if (collecting() && (rebuildAfter || folderOf(state.xml) !== folder)) void buildCollection();
}

/** Edits after a collection was built (or started) leave it out of date until rebuilt. */
function markStale(): void {
  if (building) editedWhileBuilding = true;
  else if (coll && !coll.stale) coll.stale = true;
  updateCollBar();
}

function updateCollBar(): void {
  const bar = $('coll-bar');
  bar.hidden = !collecting();
  if (bar.hidden) return;
  const folder = folderOf(state.xml);
  const parts: (string | Node)[] = ['Every XML file in ', el('code', { textContent: folder ? folder + '/' : './' })];
  if (!building && coll?.folder === folder && coll.stale) parts.push(el('span', { className: 'stale', textContent: ' · out of date' }));
  $('coll-label').replaceChildren(...parts);
  $<HTMLButtonElement>('coll-rebuild').disabled = building;
}

// ── ODD documentation: built on request in a worker, shown in place of the output ──
let documenting = false;

async function runDocs(): Promise<void> {
  const odd = state.docs;
  if (documenting || !odd) return;
  documenting = true;
  viewer?.destroy(); viewer = null;
  clearOut(); hideDownload();
  const my = seq;
  const update = progressBox('Documenting ' + odd, 'A TEI customization is merged onto the whole TEI schema, which can take a minute. You can keep editing meanwhile.');
  setStatus('Documenting ' + base(odd) + '…', 'busy');
  const t = performance.now();
  try {
    const docs = await documentOdd(snapshot(), odd, (text, done, total) =>
      update(text + (total > 0 && total !== 100 ? ` · ${done} of ${total}` : ''), done, total));
    const files = Object.keys(docs.files), read = (p: string) => docs.files[p];
    const s: Site = { files, landing: docs.landing, read, zip: base(odd).replace(/\.[^.]+$/, '') + '-docs.zip', base: await publishSite(files, read) };
    if (my === seq && state.docs === odd) {
      showSite(s);
      setStatus(`Documented · ${files.filter(f => f.endsWith('.html')).length} pages · ${Math.round((performance.now() - t) / 1000)} s`);
    }
  } catch (err) {
    if (my === seq && state.docs === odd) {
      showError(String((err as Error).message ?? err), 'Could not document ' + odd);
      setStatus('Error', 'err');
    }
  }
  documenting = false;
  // asked for again (another ODD, or the same after edits) while this one was running
  if (state.docs && state.docs !== odd) void runDocs();
}

// ── result ────────────────────────────────────────────────────────────────
export function clearOut(): void {
  seq++;
  $('hints').hidden = true;
  for (const c of [...$('out').children]) if (c.id !== 'bar') c.remove();
  $('out').classList.remove('stage');
}
/** Say what the project configuration lacks: the output is still shown, but without what it would have given. */
function showHints(hints: string[]): void {
  const box = $('hints');
  box.replaceChildren();
  box.hidden = !hints.length;
  if (!hints.length) return;
  const list = el('ul');
  for (const h of hints) list.append(el('li', { textContent: h }));
  box.append(el('strong', { textContent: 'The project configuration is incomplete:' }), list);
}

/** Show what went wrong and, when it is in a project file, where, with a way to get there. */
function showError(text: string, fallback?: string): void {
  // The error card replaces the preview, which must not cost the reader their place:
  // remember it while the preview is still attached, so the next result for the same
  // file returns there instead of the top. Detached frames and views report no
  // position, so they are let go here and the saved one is used instead.
  if (viewer && viewerKey) saved = { key: viewerKey, scroll: viewer.scrollSnapshot(), y: 0 };
  else if (pageFrame && pageKey) saved = { key: pageKey, scroll: null, y: frameScroll(pageFrame) };
  const open = site && framePage(site.frame, site.base);
  if (open) savedPage = open;
  viewer?.destroy(); viewer = null;
  pageFrame = null; pageKey = '';
  clearOut();
  const r = reportError(text, state.dir, fallback);
  const card = el('div', { className: 'error-card' });
  card.setAttribute('role', 'alert');
  const head = el('div', { className: 'error-head' });
  head.append(el('span', { className: 'error-ico', textContent: '!' }), el('strong', { textContent: r.title }));
  card.append(head, el('p', { className: 'error-msg', textContent: r.message }));
  const { file, line, column } = r;
  if (file && line) {
    const where = el('div', { className: 'error-where' });
    where.append(el('code', { textContent: file + ':' + line + (column ? ':' + column : '') }),
      el('button', { className: 'btn small', textContent: 'Go to line ' + line, onclick: () => showLine(file, line, column) }));
    card.append(where);
    if (exists(file) && isText(file)) {
      const lines = excerpt(readText(file), line, column);
      if (lines.length) {
        const code = el('div', { className: 'error-code' });
        for (const l of lines) {
          const row = el('div', { className: l.hit ? 'hit' : '' });
          row.append(el('span', { className: 'n', textContent: String(l.n) }), el('span', { textContent: l.text }));
          code.append(row);
        }
        card.append(code);
      }
    }
  }
  if (r.trace) {
    const more = el('details', { className: 'error-trace' });
    more.append(el('summary', { textContent: 'Technical details' }), el('pre', { textContent: r.trace }));
    card.append(more);
  }
  $('out').append(card);
}
const hideDownload = () => { $('download').hidden = true; hidePrint(); };
function setDownload(file: string, onclick: () => void): void {
  const dl = $<HTMLButtonElement>('download');
  // the label names only the format; the full file name is in the tooltip
  dl.innerHTML = DOWNLOAD; dl.append(file.replace(/^.*\./, '').toUpperCase());
  dl.dataset.tip = 'Download ' + file; dl.setAttribute('aria-label', 'Download ' + file); dl.hidden = false;
  dl.onclick = onclick;
}
function hidePrint(): void { $('print').hidden = true; }
/** Offer Print beside Download when the print preview is on screen. Disabled until pages are laid out. */
function setPrint(ready: boolean): void {
  const b = $<HTMLButtonElement>('print');
  b.innerHTML = PRINT; b.append('Print');
  b.dataset.tip = 'Open the browser print dialog for the paged preview. Set margins to none and match the paper size if the pages look scaled.';
  b.hidden = false; b.disabled = !ready;
}

/** Show a preview on paper over a neutral ground, apart from the app's own chrome. */
function showOnPaper(frame: HTMLIFrameElement, kind: 'page' | 'paged' = 'page'): HTMLElement {
  const paper = el('div', { className: kind === 'paged' ? 'paper paged' : 'paper' });
  paper.append(frame);
  $('out').classList.add('stage'); $('out').append(paper);
  return paper;
}

/** A centred note for previews that take a while. No animated bar: Paged.js
 *  already occupies the main thread, and an indeterminate <progress> fights it. */
function loadingBox(title: string, hint = ''): HTMLElement {
  const box = el('div', { className: 'docs-progress' });
  box.append(el('span', { className: 'spinner' }), el('strong', { textContent: title }));
  if (hint) box.append(el('p', { className: 'hint', textContent: hint }));
  return box;
}

/** Show a result; true when its preview is still loading and will set the status itself. */
function showResult({ mode, name, result, images }: Result): boolean {
  if (typeof result === 'object' && 'base' in result) { showSite(result); return false; }
  // keep the scroll position when the same file is regenerated, and return to where
  // the reader was when an error had replaced the preview in between
  const key = mode + ':' + name;
  const scroll = viewer && viewerKey === key ? viewer.scrollSnapshot() : saved?.key === key ? saved.scroll : null;
  const pageY = pageFrame && pageKey === key ? frameScroll(pageFrame) : saved?.key === key ? saved.y : 0;
  saved = null;
  viewer?.destroy(); viewer = null;
  clearOut();
  const my = seq;
  const file = name.replace(/\.[^.]+$/, '') + '.' + EXT[mode];
  const save = () => download(file, result as BlobPart, typeof result === 'string' ? 'text/plain' : 'application/octet-stream');
  setDownload(file, save);
  hidePrint();
  const rendered = PREVIEW.has(mode) && state.view === 'rendered';
  if (typeof result !== 'string') {
    const card = el('div', { className: 'filecard' });
    const btn = el('button', { className: 'btn primary', textContent: '↓ Download', onclick: save });
    card.append(el('div', { className: 'ico', textContent: mode === 'epub' ? '📖' : '📄' }),
      el('div', { className: 'name', textContent: file }),
      el('div', { className: 'size', textContent: (result.length / 1024).toFixed(1) + ' KB · binary output' }), btn);
    $('out').append(card);
  } else if (mode === 'typst' && rendered) {
    void showPdf(name, result, images, my);
    return true;
  } else if (mode === 'markdown' && rendered) {
    markdownFrame(result).then(f => { if (my === seq) showOnPaper(f); }, err => { if (my === seq) showError(String(err)); });
  } else if (rendered) {
    return showPage(mode, name, result, key, pageY, my);
  } else {
    showSource(result, mode, key, scroll);
  }
  return false;
}

// ── web and print pages: on their own, or with the assets their template links ──
let pageFrame: HTMLIFrameElement | null = null, pageKey = '';
const frameScroll = (f: HTMLIFrameElement) => { try { return f.contentWindow?.scrollY ?? 0; } catch { return 0; } };
/** Called with the print frame's message once Paged.js has laid out its pages (or failed to load). */
let pagedDone: ((frame: Window, m: PagedMessage) => void) | null = null;
/** Paged.js normally reports back; if it never does, show the frame as it is after this long. */
const PAGED_TIMEOUT = 60_000;

/**
 * Show a rendered page. The files it needs beside it — the assets its template
 * links ([transform.web] assets) and the images the document itself references —
 * are copied beside it as `opm transform -o` does, and the page is served
 * with them through the service worker; when it needs nothing beside it, it is
 * shown alone. Print mode injects Paged.js so CSS Paged Media becomes on-screen
 * page boxes; the frame stays hidden behind a loading box until the pages are
 * laid out. Returns true when it will set the status itself.
 */
function showPage(mode: Mode, name: string, html: string, key: string, y: number, my: number): boolean {
  const paged = mode === 'print';
  const preview = paged ? withPagedJs(html) : html;
  const page = name.replace(/\.[^.]+$/, '') + '.html', out = '/tmp/opm-page/' + state.project;
  let s;
  try { s = pageSite(state.dir, mode, page, preview, out, state.xml); }
  catch (err) { showError(String(err), 'The preview could not be built'); return false; }
  const show = (frame: HTMLIFrameElement) => {
    // regenerated: back to where the reader was (paged layout changes heights, so skip print)
    if (y && !paged) frame.addEventListener('load', () => frame.contentWindow?.scrollTo(0, y), { once: true });
    pageFrame = frame; pageKey = key;
    const paper = showOnPaper(frame, paged ? 'paged' : 'page');
    if (paged) waitForPages(frame, paper, my);
  };
  if (paged) { setPrint(false); setStatus('Laying out pages…', 'busy'); }
  if (!s) { show(el('iframe', { srcdoc: preview })); return paged; }
  const { files } = s, read = (p: string) => py.FS.readFile(out + '/' + p) as Uint8Array;
  publishSite(files, read).then(base => { if (my === seq) show(el('iframe', { src: base + page })); },
    err => { if (my === seq) showError(String(err)); });
  return paged;
}

/** Keep the print frame hidden behind a loading box until Paged.js reports its pages. */
function waitForPages(frame: HTMLIFrameElement, paper: HTMLElement, my: number): void {
  paper.classList.add('loading');
  const over = el('div', { className: 'loading-over' });
  over.append(loadingBox('Laying out pages…', 'Paged.js splits the print output into pages. Long documents take a few seconds.'));
  $('out').append(over);
  const finish = (m: PagedMessage | null) => {
    clearTimeout(timer); pagedDone = null;
    over.remove(); paper.classList.remove('loading');
    if (my !== seq) return;
    setPrint(true);
    if (m?.opmPaged === 'done') setStatus('Up to date · ' + (m.pages ?? '?') + ' pages');
    else if (m?.opmPaged === 'error') setStatus('Paged.js could not be loaded: showing the print output unpaged', 'err');
    else setStatus('Page layout did not report back: showing the print output as it is');
  };
  const timer = setTimeout(() => { if (my === seq) finish(null); }, PAGED_TIMEOUT);
  pagedDone = (source, m) => { if (source === frame.contentWindow) finish(m); };
}

let site: { frame: HTMLIFrameElement; base: string } | null = null;

/** Show the chunked pages, staying on the page the reader had open if it still exists. */
/** `keep` is the page to stay on when the frame showing it was already removed (by a progress note). */
function showSite(s: Site, keep = ''): void {
  // the live frame, a page kept across a rebuild, or the one open before an error
  const page = (site && framePage(site.frame, site.base)) || keep || savedPage;
  savedPage = '';
  viewer?.destroy(); viewer = null;
  clearOut();
  setDownload(s.zip, () => download(s.zip, toZip(Object.fromEntries(s.files.map(p => [p, s.read(p)]))) as BlobPart, 'application/zip'));
  const frame = el('iframe', { src: s.base + (page && s.files.includes(page) ? page : s.landing) });
  const my = seq;
  frame.addEventListener('load', () => {
    if (my === seq && !servedByWorker(frame)) showError('The preview frame bypassed the service worker, so its pages could not be served. '
      + 'This happens after a hard reload, or with “Bypass for network” on in the developer tools. Reload the page normally.', 'The preview could not be shown');
  }, { once: true });
  site = { frame, base: s.base };
  showOnPaper(frame);
}

/** Beyond this size highlighting costs more than it helps; fall back to plain text. */
const HIGHLIGHT_LIMIT = 500_000;
const SOURCE_KIND: Partial<Record<Mode, EditorKind>> = { web: 'html', print: 'html' };

let viewer: EditorView | null = null, viewerKey = '';

function showSource(text: string, mode: Mode, key: string, scroll: ReturnType<EditorView['scrollSnapshot']> | null): void {
  if (text.length > HIGHLIGHT_LIMIT) { $('out').append(el('pre', { textContent: text })); return; }
  const host = el('div', { className: 'source' });
  $('out').append(host);
  viewer = createViewer(host, text, SOURCE_KIND[mode] ?? ''); viewerKey = key;
  if (scroll) viewer.dispatch({ effects: scroll });
}

async function showPdf(name: string, source: string, images: string[], my: number): Promise<void> {
  const first = !typstLoaded();
  setStatus(first ? 'Loading the Typst compiler…' : 'Compiling PDF…', 'busy');
  const box = loadingBox(first ? 'Loading the Typst compiler…' : 'Compiling PDF…',
    first ? 'The first time, the PDF compiler (about 9 MB) is downloaded; after that it comes from the browser\'s cache.' : '');
  $('out').append(box);
  try {
    const pdf = await compilePdf(source, images);
    if (my !== seq) return;
    box.remove();
    const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
    $('out').append(el('iframe', { src: url }));
    const file = name.replace(/\.[^.]+$/, '') + '.pdf';
    setDownload(file, () => el('a', { href: url, download: file }).click());
    setStatus('PDF ready');
  } catch (err) {
    if (my !== seq) return;
    showError(String((err as Error).message || err), 'PDF compilation failed');
    setStatus('Error', 'err');
  }
}

// ── modes, view toggle, templates, command line ───────────────────────────
/** When the modes scroll (a narrow output pane), keep the chosen one in sight; run after layout. */
function revealMode(): void {
  const modes = $('modes'), b = modes.querySelector<HTMLElement>('[aria-pressed=true]');
  if (!b || modes.scrollWidth <= modes.clientWidth) return;
  const r = b.getBoundingClientRect(), box = modes.getBoundingClientRect();
  if (r.left < box.left) modes.scrollLeft -= box.left - r.left;
  else if (r.right > box.right) modes.scrollLeft += r.right - box.right;
}

function updateModeUi(): void {
  for (const b of $('modes').children as HTMLCollectionOf<HTMLElement>) b.setAttribute('aria-pressed', String(!state.docs && b.dataset.mode === state.mode));
  requestAnimationFrame(revealMode);
  $('out-mode').textContent = state.docs ? 'documentation' : state.mode === 'chunk' ? 'website' : state.mode;
  $('docs-bar').hidden = !state.docs; $('docs-odd').textContent = state.docs;
  const scope = $('scope');
  scope.hidden = !!state.docs || state.mode !== 'chunk';
  for (const b of scope.children as HTMLCollectionOf<HTMLElement>) b.setAttribute('aria-pressed', String(b.dataset.s === state.scope));
  updateCollBar();
  const view = $('view'), preview = PREVIEW.has(state.mode) && !state.docs;
  view.hidden = !preview;
  view.firstElementChild!.textContent = state.mode === 'typst' ? 'PDF' : 'Rendered';
  view.lastElementChild!.textContent = ({ markdown: 'Markdown', typst: 'Typst' } as Partial<Record<Mode, string>>)[state.mode] || 'HTML';
  if (!preview) state.view = 'code';
  else if (state.view === 'code' && !view.dataset.touched) state.view = 'rendered';
  for (const b of view.children as HTMLCollectionOf<HTMLElement>) b.setAttribute('aria-pressed', String(b.dataset.v === state.view));
  updatePick();
}

// the template menu lists the project's own templates; its choice is written to opm.toml
function refreshTemplates(): void {
  const kind = state.docs ? undefined : TEMPLATE_KIND[state.mode];
  $('tpl-field').hidden = !kind || !state.project;
  if (!kind || !state.project) return;
  const sel = $<HTMLSelectElement>('tpl');
  sel.replaceChildren(new Option('opm default', ''));
  const suffix = ({ html: /\.html\.(j2|tpl)$/, typ: /\.typ\.(j2|tpl)$/ })[kind];
  // web and print share the .html suffix: print templates carry "print" in their name
  const print = (p: string) => /print[^/]*$/.test(p);
  // opm/ holds the base templates the others extend (opm init --base): not pages of their own
  const paths = projectFiles().filter(p => suffix.test(p) && !/(^|\/)opm\//.test(p)
    && (kind !== 'html' || print(p) === (state.mode === 'print')));
  // list templates by file name without folder and suffix; the full path only where two names clash
  const short = (p: string) => p.replace(/^.*\//, '').replace(suffix, '');
  const clash = (p: string) => paths.some(q => q !== p && short(q) === short(p));
  for (const p of paths) {
    const o = new Option(clash(p) ? p : short(p), p);
    o.title = p; sel.append(o);
  }
  const cur = tomlString(config(), 'transform.' + state.mode, 'template');
  if (cur && ![...sel.options].some(o => o.value === cur)) sel.append(new Option(short(cur) + ' (missing)', cur));
  sel.value = cur;
  sel.title = cur || 'opm default';
}

function updateCommand(): void {
  if (!state.project) { $('cmd').textContent = ''; $('warn').hidden = true; return; }
  $('cmd').textContent = state.docs ? `$ opm odd document ${state.docs} --force --preview`
    : state.mode === 'chunk' && state.scope === 'collection'
    ? `$ opm chunk ${folderOf(state.xml) ? folderOf(state.xml) + '/' : '.'} --force --preview`
    : state.mode === 'chunk'
    ? `$ opm chunk ${state.xml || '<no XML source>'} --force --preview`
    : `$ opm transform ${state.xml || '<no XML source>'} -t ${state.mode} -o output.${EXT[state.mode]}`;
  const w = mismatch();
  $('warn').hidden = !w; $('warn').textContent = w;
  $('note').hidden = state.docs !== '' || state.mode !== 'chunk' || !usesPagefind();
}

/** Whether the project switches the pagefind profile on, whose search index only `opm chunk` can build. */
function usesPagefind(): boolean {
  const profiles = config().project?.profiles ?? [];
  // booleans are not in config(): [context.features.pagefind] enabled = false is read from the text
  const off = /^\s*\[context\.features\.pagefind\][^[]*^\s*enabled\s*=\s*false/m.test(readText('opm.toml'));
  return (Array.isArray(profiles) ? profiles : [profiles]).includes('pagefind') && !off;
}

/** Warn when the bundled ODD in use does not match the document's vocabulary. */
function mismatch(): string {
  const src = state.xml ? readText(state.xml) : '', odd = base(oddPath());
  const kind = vocabularyOf(src);
  const expect = ({ 'teipublisher.odd': 'tei', 'jats.odd': 'jats', 'docbook.odd': 'docbook' } as Record<string, string>)[odd];
  return kind && expect && kind !== expect ? `⚠ ${odd} is meant for ${expect.toUpperCase()}, but the source looks like ${kind.toUpperCase()}.` : '';
}

export function initOutput(): void {
  // the buttons and their descriptions are in index.html
  for (const b of $('modes').children as HTMLCollectionOf<HTMLElement>) b.onclick = () => setMode(b.dataset.mode as Mode);
  new ResizeObserver(revealMode).observe($('modes'));
  const view = $('view');
  for (const b of view.children as HTMLCollectionOf<HTMLElement>) b.onclick = () => {
    state.view = b.dataset.v as typeof state.view; view.dataset.touched = '1';
    for (const x of view.children) x.setAttribute('aria-pressed', String(x === b));
    // leaving a preview that was still loading must not leave its busy status behind
    if (last && !showResult(last)) setStatus('Up to date');
  };
  window.addEventListener('message', e => {
    const m = e.data as PagedMessage | null;
    if (pagedDone && e.source && m && typeof m === 'object' && 'opmPaged' in m) pagedDone(e.source as Window, m);
  });
  $('tpl').onchange = () => {
    const v = $<HTMLSelectElement>('tpl').value, sec = 'transform.' + state.mode, toml = readText('opm.toml');
    writeFile('opm.toml', v ? setToml(toml, sec, 'template', v) : unsetToml(toml, sec, 'template'));
    emit('files');
  };
  $('print').onclick = () => { try { pageFrame?.contentWindow?.print(); } catch {} };
  $('copy-cmd').onclick = () => {
    try { void navigator.clipboard.writeText(($('cmd').textContent ?? '').replace(/^\$ /, '')); } catch {}
    $('copy-cmd').textContent = 'Copied';
    setTimeout(() => $('copy-cmd').textContent = 'Copy', 1400);
  };

  on('project', () => {
    coll = null;
    updateModeUi(); refreshTemplates(); updateCommand();
    if (state.project) requestRun(); else { last = null; clearOut(); hideDownload(); }
  });
  for (const b of $('scope').children as HTMLCollectionOf<HTMLElement>) b.onclick = () => {
    if (state.scope === b.dataset.s) return;
    state.scope = b.dataset.s as typeof state.scope;
    updateModeUi(); updateCommand(); requestRun();
  };
  $('coll-rebuild').onclick = () => void buildCollection();
  $('docs-rebuild').onclick = () => void runDocs();
  $('docs-close').onclick = () => setMode(state.mode);
  on('docs', () => { updateModeUi(); refreshTemplates(); updateCommand(); if (state.docs) void runDocs(); else requestRun(); });
  on('source', () => { updateModeUi(); refreshTemplates(); updateCommand(); requestRun(); });
  on('files', () => { markStale(); refreshTemplates(); updateCommand(); requestRun(); });
  on('config', () => { markStale(); refreshTemplates(); updateCommand(); });
  on('edit', () => { markStale(); if (!collecting()) schedule(); });
  updateModeUi();
}
