// ── source editor: tabs, breadcrumbs, CodeMirror or a binary preview ──────
import { closeTab, documentOdd, openFile, showFile } from '../actions.ts';
import { IMAGES } from '../config.ts';
import { base, dirOf, exists, extOf, isOdd, isSource, normPath, readBytes, readText, writeFile } from '../project/fs.ts';
import { roleOf } from '../project/pipeline.ts';
import { isText } from '../project/zip.ts';
import { emit, on, state } from '../state.ts';
import { createEditor, type EditorKind, type Validity, type ViewMark } from './codemirror.ts';
import { schemaFor } from './xmlSchema.ts';
import { $, el } from './dom.ts';
import { icon } from './icons.ts';
import { formatOdd } from '@teipublisher/odd-editor/model';
import { packagedOdd, ready, xpathProblem } from '../runtime/opm.ts';
import '@teipublisher/odd-editor';
import type { OddEditor, OddHost, XPathProblem } from '@teipublisher/odd-editor';
import { oddRuleMenu } from './oddRule.ts';

let editor: ReturnType<typeof createEditor>;
let oddEditor: OddEditor;
/** The ODD the visual editor last showed, so reopening it keeps the selection. */
let oddShown = '';
/** The file in the source editor, and where the reader stood in each file shown there. */
let sourceShown = '';
const marks = new Map<string, ViewMark>();

function editorKind(p: string): EditorKind {
  const e = extOf(p), n = base(p);
  if (e === 'toml') return 'toml';
  if (e === 'css') return 'css';
  if (e === 'py') return 'python';
  if (/\.html\.tpl$/.test(n)) return 'jinks-html';
  if (e === 'tpl') return 'jinks';
  if (/\.html\.j2$|\.html?$/.test(n)) return 'html';
  if (e === 'j2') return 'jinja';
  if (e === 'tex') return 'stex';
  if (['xml', 'odd', 'tei', 'xsd', 'rng', 'xsl', 'xslt', 'svg', 'xhtml'].includes(e)) return 'xml';
  return '';
}

const visualOdd = (p: string) => !!p && state.oddView === 'visual' && isOdd(p);

/** Show p's text, with autocompletion and validation from its schema when it is XML. */
function show(p: string): void {
  const text = readText(p), kind = editorKind(p);
  editor.setValue(text, kind);
  if (kind === 'xml') editor.useSchema(schemaFor(p, text));
  else if (p === 'opm.toml' || p.endsWith('/opm.toml')) editor.useOpmToml();
  const m = marks.get(p);
  if (m) editor.restore(m);
  sourceShown = p;
}

function render(): void {
  const p = state.file, text = !!p && isText(p), visual = visualOdd(p);
  // taken before the editor is hidden, which loses its scroll position
  if (sourceShown && !$('src').hidden) marks.set(sourceShown, editor.mark());
  sourceShown = '';
  $('src').hidden = !text || visual; $('oddvis').hidden = !visual; $('preview').hidden = text || visual;
  // the pill speaks for the source editor only
  if (visual || !text) renderValidity(null);
  if (visual) showOdd(p);
  else if (text) show(p);
  else if (p) showBinary(p);
  else showNothing();
  renderTabs(); renderKind();
}

/** Pick up changes made outside the editor, e.g. an upload or the template menu. */
function reload(): void {
  const p = state.file;
  if (visualOdd(p)) oddEditor.reload();
  else if (p && isText(p) && readText(p) !== editor.getValue()) show(p);
  renderTabs(); renderKind();
}

/** XPath fields are checked by opm's own parser; it skips rules it cannot evaluate. */
function checkXPath(expr: string): XPathProblem | null | undefined {
  if (!ready()) return undefined; // opm still loading: check again later
  const problem = xpathProblem(expr);
  if (!problem) return null;
  if (/^(eXist function|XQuery )/.test(problem)) {
    return { level: 'warning', message: `Works only in TEI Publisher (${problem}); opm skips it.` };
  }
  return { level: 'error', message: `Invalid XPath: ${problem.replace(/^not XPath 3\.1: /, '')}. opm skips it.` };
}

function showOdd(p: string): void {
  const host: OddHost = {
    read: () => readText(p),
    write(text) {
      writeFile(p, text);
      renderKind();
      emit('config', 'edit');
    },
    // A sibling file first, as opm resolves it, then the ODDs shipped with opm
    parent(source) {
      const sibling = normPath(dirOf(p) + source);
      return sibling !== p && exists(sibling) ? readText(sibling) : packagedOdd(source);
    },
    showSource: () => setOddView('source'),
    checkXPath,
  };
  oddEditor.channel = state.mode;
  oddEditor.open(host, p !== oddShown);
  oddShown = p;
}

function setOddView(v: typeof state.oddView): void {
  if (v === state.oddView) return;
  oddEditor.flush();
  state.oddView = v;
  render();
}

/** Open an ODD in the visual editor at the elementSpec `ident` and its nth model; false if it has no such spec. */
export function revealOddRule(p: string, ident: string, n?: number): boolean {
  oddEditor.flush();
  state.oddView = 'visual';
  if (p !== state.file) showFile(p); else render();
  return oddEditor.reveal(ident, n);
}

/** The last tab was closed: drop its text, so nothing stale stays in the editor. */
function showNothing(): void {
  editor.setValue('', '');
  $('preview').replaceChildren(el('p', { className: 'hint', textContent: 'No file open. Pick one in the file list.' }));
}

function showBinary(p: string): void {
  const pv = $('preview'), bytes = readBytes(p);
  pv.replaceChildren();
  if (IMAGES.has(extOf(p))) {
    pv.append(el('img', { src: URL.createObjectURL(new Blob([bytes as BlobPart])), alt: base(p) }));
  } else {
    const card = el('div', { className: 'filecard' });
    card.append(
      el('div', { className: 'ico', textContent: '📄' }),
      el('div', { className: 'name', textContent: base(p) }),
      el('div', { className: 'size', textContent: (bytes.length / 1024).toFixed(1) + ' KB · binary file' }),
    );
    pv.append(card);
  }
}

function renderTabs(): void {
  const tabs = $('tabs'), left = tabs.scrollLeft;
  tabs.replaceChildren(...state.open.map(p => {
    const b = el('button', { className: 'tab' });
    b.dataset.tip = p;
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(p === state.file));
    const x = el('span', { className: 'x', textContent: '×' });
    x.dataset.tip = 'Close';
    b.append(el('span', { className: 'ico', textContent: icon(p) }), el('span', { className: 'lbl', textContent: base(p) }), x);
    b.onclick = e => { if ((e.target as Element).classList.contains('x')) closeTab(p); else openFile(p); };
    return b;
  }));
  // replacing the tabs resets the scroll position: restore it, then bring the current tab into view
  tabs.scrollLeft = left;
  // (by hand: scrollIntoView would also scroll the panes around it)
  const cur = tabs.querySelector<HTMLElement>('[aria-selected=true]');
  if (cur) {
    const start = cur.offsetLeft, end = start + cur.offsetWidth;
    if (start < tabs.scrollLeft) tabs.scrollLeft = start;
    else if (end > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = end - tabs.clientWidth;
  }
  updateTabsMore();
}

/** Show the menu of all open files only when some tabs are scrolled out of view. */
function updateTabsMore(): void {
  const tabs = $('tabs');
  $('tabs-more').hidden = tabs.scrollWidth <= tabs.clientWidth + 1;
}

function closeTabsMenu(): void {
  $('tabs-pop').hidden = true;
  $('tabs-more').setAttribute('aria-expanded', 'false');
}

function openTabsMenu(): void {
  const pop = $('tabs-pop'), btn = $('tabs-more');
  pop.replaceChildren(...state.open.map(p => {
    const b = el('button', { onclick: () => { closeTabsMenu(); openFile(p); } });
    b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(p === state.file));
    b.title = p;
    b.append(el('span', { className: 'ck', textContent: p === state.file ? '✓' : '' }), el('span', { className: 'nm', textContent: base(p) }));
    return b;
  }));
  pop.hidden = false;
  // right-aligned under the button, kept inside the window
  const r = btn.getBoundingClientRect();
  pop.style.left = Math.max(16, r.right - pop.offsetWidth) + 'px'; pop.style.top = (r.bottom + 4) + 'px';
  btn.setAttribute('aria-expanded', 'true');
  (pop.querySelector<HTMLElement>('[aria-checked=true]') ?? pop.querySelector('button'))?.focus();
}

function initTabs(): void {
  const tabs = $('tabs'), pop = $('tabs-pop');
  // a vertical wheel scrolls the tab strip sideways
  tabs.addEventListener('wheel', e => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault(); tabs.scrollLeft += e.deltaY;
  }, { passive: false });
  new ResizeObserver(updateTabsMore).observe(tabs);
  $('tabs-more').onclick = () => { if (pop.hidden) openTabsMenu(); else closeTabsMenu(); };
  document.addEventListener('pointerdown', e => {
    if (!pop.hidden && !(e.target as Element).closest('#tabs-pop, #tabs-more')) closeTabsMenu();
  });
  pop.addEventListener('keydown', e => {
    const items = [...pop.querySelectorAll('button')], i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { closeTabsMenu(); $('tabs-more').focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Tab') closeTabsMenu();
  });
}

function renderKind(): void {
  const p = state.file, crumbs = $('crumbs'), role = $('role');
  crumbs.replaceChildren(); role.hidden = true;
  if (!p) { $('kind').textContent = ''; return; }
  const parts = p.split('/');
  parts.forEach((seg, i) => {
    crumbs.append(el('span', { textContent: seg, className: i === parts.length - 1 ? 'last' : '' }));
    if (i < parts.length - 1) crumbs.append(el('span', { textContent: '/', className: 'sl' }));
  });
  const r = roleOf(p);
  if (r) { role.textContent = r; role.hidden = false; }
  const text = isText(p) ? readText(p) : '';
  const lines = text ? text.split('\n').length + ' lines' : '';
  const inherits = extOf(p) === 'odd' && text.match(/<schemaSpec[^>]*\ssource="([^"]+)"/)?.[1];
  $('kind').textContent = [inherits && 'inherits ' + inherits, lines].filter(Boolean).join(' · ');
  const odd = $('oddview');
  odd.hidden = !isOdd(p);
  $('fmt').hidden = !isOdd(p) || state.oddView === 'visual';
  $('odd-doc').hidden = !isOdd(p);
  for (const b of odd.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.v === state.oddView));
}

/** The pill beside the file's role: checking, valid, or how many problems. */
function renderValidity(v: Validity): void {
  const b = $('validity');
  b.hidden = v === null;
  if (v === null) return;
  b.dataset.state = v === 'checking' ? 'checking' : v ? 'invalid' : 'valid';
  b.textContent = v === 'checking' ? 'Checking…' : v ? `${v === 200 ? '200+' : v} ${v === 1 ? 'error' : 'errors'}` : 'Valid';
  b.title = v === 'checking' ? 'Checking the document against its schema' : v ? 'Not valid against its schema. Click to go to the next problem (F8)' : 'Valid against its schema';
}

/** Show a line of a file in the source editor, without changing the document being transformed. */
export function showLine(p: string, line: number, column?: number): void {
  if (isOdd(p)) setOddView('source');
  if (p !== state.file) showFile(p);
  editor.goTo(line, column);
}

export function initEditor(): void {
  initTabs();
  editor = createEditor($('src'), () => {
    if (!state.file) return;
    writeFile(state.file, editor.getValue());
    renderKind();
    // opm.toml and ODDs decide the pipeline; other files only change the output
    emit(state.file === 'opm.toml' || extOf(state.file) === 'odd' ? 'config' : 'edit', 'edit');
  }, renderValidity, () => (isSource(state.file) ? oddRuleMenu : []));
  $('validity').onclick = () => { if ($('validity').dataset.state === 'invalid') editor.nextProblem(); };
  $('odd-doc').onclick = () => { if (state.file) { oddEditor.flush(); documentOdd(state.file); } };
  $('fmt').onclick = () => { if (state.file) editor.replace(formatOdd(editor.getValue())); };
  oddEditor = $<OddEditor>('oddvis');
  for (const b of $('oddview').children as HTMLCollectionOf<HTMLElement>) b.onclick = () => setOddView(b.dataset.v as typeof state.oddView);
  // The visual editor marks the rules that fire for the current output mode
  on('source', () => { oddEditor.channel = state.mode; });
  on('file', () => { oddEditor.flush(); render(); });
  on(['files', 'project'], reload);
  on(['config', 'source'], renderKind);
}
