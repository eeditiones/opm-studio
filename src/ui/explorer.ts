// ── explorer: the pipeline summary and the file tree ──────────────────────
import { openFile, showFile } from '../actions.ts';
import { TEMPLATE_KIND } from '../config.ts';
import { trackAdded } from '../telemetry.ts';
import { setToml } from '@teipublisher/oddity-language-server/edit';
import { abs, base, dirOf, exists, firstXml, makeDir, normPath, readText, renamePath, walk, writeFile, type Entry } from '../project/fs.ts';
import { pipelineFiles, roleOf, vocabularyOf } from '../project/pipeline.ts';
import { projectVocabulary, removePath, skeleton, type SkeletonKind } from '../runtime/opm.ts';
import { emit, on, state } from '../state.ts';
import { ask, confirmDelete, notify } from './dialog.ts';
import { $, el } from './dom.ts';
import { icon } from './icons.ts';

const collapsed = new Set<string>();

// moving files and folders by dragging them onto a folder, onto a file (beside it) or onto empty space (top level)
const MOVE = 'application/x-opm-path';
let dragging: Entry | null = null;
const clearDrop = () => { document.querySelectorAll('#tree .dropover').forEach(r => r.classList.remove('dropover')); $('tree').classList.remove('rootover'); };
/** The folder a drag at e would move into, '' for the top level; null where it cannot go. */
function dropFolder(e: DragEvent): string | null {
  if (!dragging) return null;
  const row = (e.target as Element).closest?.<HTMLElement>('#tree .row');
  const folder = row ? (row.dataset.dir ? row.dataset.path! : dirOf(row.dataset.path!).replace(/\/$/, '')) : '';
  // not where it is already, nor into itself
  if (folder === dirOf(dragging.path).replace(/\/$/, '') || (dragging.dir && (folder === dragging.path || folder.startsWith(dragging.path + '/')))) return null;
  return folder;
}
function initMove(): void {
  const tree = $('tree');
  tree.addEventListener('dragover', e => {
    if (!e.dataTransfer?.types.includes(MOVE)) return;
    clearDrop();
    const folder = dropFolder(e);
    if (folder === null) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    if (folder) tree.querySelector<HTMLElement>(`.row[data-dir="1"][data-path="${CSS.escape(folder)}"]`)?.classList.add('dropover');
    else tree.classList.add('rootover');
  });
  tree.addEventListener('dragleave', e => { if (!tree.contains(e.relatedTarget as Node)) clearDrop(); });
  tree.addEventListener('drop', e => {
    const folder = dropFolder(e), f = dragging;
    clearDrop();
    if (folder === null || !f) return;
    e.preventDefault();
    collapsed.delete(folder);
    moveEntry(f, (folder ? folder + '/' : '') + base(f.path));
  });
}

function renderTree(): void {
  const tree = $('tree');
  tree.replaceChildren();
  renderPipeline();
  if (!state.project) return;
  // .opm/ is opm's own bookkeeping (init.json): saved and synced, but not shown
  const items = walk().filter(f => !/^\.opm(\/|$)/.test(f.path)), pipeline = pipelineFiles();
  const sorted = [...items.filter(f => f.path === 'opm.toml'), ...foldersFirst(items).filter(f => f.path !== 'opm.toml')];
  for (const f of sorted) {
    if ([...collapsed].some(c => f.path.startsWith(c + '/'))) continue;
    const role = f.dir ? '' : roleOf(f.path, pipeline);
    const row = el('div', { className: 'row' + (f.dir ? ' dir' : '') + (f.path === state.file ? ' sel' : '') });
    row.style.setProperty('--d', String(f.path.split('/').length - 1));
    row.dataset.path = f.path; row.dataset.dir = f.dir ? '1' : '';
    // opm.toml has to stay at the top, where opm looks for it
    row.draggable = f.path !== 'opm.toml';
    row.ondragstart = e => { dragging = f; e.dataTransfer!.setData(MOVE, f.path); e.dataTransfer!.effectAllowed = 'move'; };
    row.ondragend = () => { dragging = null; clearDrop(); };
    // an ODD not in use gets a button that makes the transforms use it
    const use = !f.dir && /\.odd$/i.test(f.path) && f.path !== pipeline.odd
      ? '<button data-a="use" class="use" aria-label="Use for transforms" data-tip="Use this ODD for transforms">▶</button>' : '';
    // the upload button is wired in uploads.ts, which owns everything about uploading
    const up = f.dir ? '<button data-a="up" aria-label="Upload files into this folder" data-tip="Upload files into this folder">↑</button>' : '';
    row.innerHTML = `<span class="cr"></span><span class="tg"></span><span class="nm"></span><span class="rd"></span><span class="act">${use}${up}${f.dir ? '<button data-a="dir" aria-label="New folder" data-tip="New folder inside">+</button>' : ''}<button data-a="ren" aria-label="Rename">✎</button><button data-a="del" aria-label="Delete">✕</button></span>`;
    const [cr, tg, nm, rd] = row.children as unknown as HTMLElement[];
    cr.textContent = f.dir ? (collapsed.has(f.path) ? '▸' : '▾') : '';
    tg.textContent = f.dir ? '' : icon(f.path);
    nm.textContent = base(f.path);
    if (role && role !== 'Project config') rd.dataset.tip = role; else rd.remove();
    row.onclick = e => {
      const a = (e.target as Element).closest('button')?.dataset.a;
      if (a === 'del') return void deleteEntry(f);
      if (a === 'ren') return void renameEntry(f);
      if (a === 'use') return useOdd(f.path);
      if (a === 'dir') return void newFolder(f.path);
      // 'up' is left to uploads.ts, which listens for it on the tree
      if (a === 'up') return;
      if (f.dir) { collapsed.has(f.path) ? collapsed.delete(f.path) : collapsed.add(f.path); renderTree(); }
      else openFile(f.path);
    };
    tree.append(row);
  }
}

// the files opm.toml says take part in a transform, in the order they are used
function renderPipeline(): void {
  const box = $('pipeline');
  box.replaceChildren();
  box.hidden = !state.project;
  if (!state.project) return;
  const f = pipelineFiles();
  const rows: [string, string, string][] = [['Source', f.source, 'none'], ['ODD', f.odd, 'none']];
  if (TEMPLATE_KIND[state.mode]) rows.push(['Template', f.template, 'opm default']);
  for (const [role, p, none] of rows) {
    const there = !!p && exists(p);
    const b = el('button', { className: 'pipe' + (!p ? ' off' : !there ? ' miss' : p === state.file ? ' on' : '') });
    if (p) b.dataset.tip = p;
    b.append(el('span', { className: 'r', textContent: role }),
      el('span', { className: 'n', textContent: p ? base(p) + (there ? '' : ' (missing)') : none }));
    if (there) b.onclick = () => openFile(p);
    box.append(b);
  }
}

// folders first within each directory, files after, as a file manager would list them
function foldersFirst(items: Entry[]): Entry[] {
  const byDir = new Map<string, Entry[]>();
  for (const f of items) { const d = dirOf(f.path); (byDir.get(d) ?? byDir.set(d, []).get(d)!).push(f); }
  const out: Entry[] = [];
  const visit = (d: string) => {
    const list = (byDir.get(d) ?? []).sort((a, b) => (Number(b.dir) - Number(a.dir)) || base(a.path).localeCompare(base(b.path)));
    for (const f of list) { out.push(f); if (f.dir) visit(f.path + '/'); }
  };
  visit('');
  return out;
}

const inside = (p: string, f: Entry) => p === f.path || p.startsWith(f.path + '/');

async function deleteEntry(f: Entry): Promise<void> {
  if (!await confirmDelete(f.dir ? 'Delete folder?' : 'Delete file?', f.path, f.dir ? ' and everything in it will be removed.' : ' will be removed.')) return;
  removePath(abs(f.path));
  state.open = state.open.filter(p => !inside(p, f));
  if (inside(state.xml, f)) state.xml = firstXml();
  emit('files', 'source');
  if (inside(state.file, f)) showFile(state.open[0] || '');
}

async function renameEntry(f: Entry): Promise<void> {
  const to = (await ask({ title: f.dir ? 'Rename folder' : 'Rename file', text: 'New path, relative to the project root.', ok: 'Rename', input: f.path }))?.trim();
  if (to) moveEntry(f, to);
}

/** Move or rename a file or folder to path to, and follow it wherever it is open. */
function moveEntry(f: Entry, to: string): void {
  if (to === f.path) return;
  if (exists(to)) return void notify('Already exists', ' exists already.', to);
  renamePath(f.path, to);
  const re = (p: string) => p === f.path ? to : p.startsWith(f.path + '/') ? to + p.slice(f.path.length) : p;
  state.open = state.open.map(re); state.xml = re(state.xml);
  emit('files', 'source');
  showFile(re(state.file));
}


/** Where a new file of kind goes, numbered if that path is taken. */
function suggestPath(kind: string): string {
  const p = ({ odd: 'odd/custom.odd', css: 'odd/custom.css', html: 'templates/document.html.tpl', print: 'templates/print.html.tpl', typ: 'templates/document.typ.tpl', xml: 'data/document.xml' } as Record<string, string>)[kind];
  if (!p) return 'templates/';
  const [, stem, ext] = p.match(/^(.*?)(\.[^/]*)$/)!;
  let q = p;
  for (let i = 2; exists(q); i++) q = `${stem}-${i}${ext}`;
  return q;
}

/** Ask what to create: kind and path; null when cancelled. */
function askNew(): Promise<{ kind: SkeletonKind | ''; vocab: string; path: string } | null> {
  const dlg = $<HTMLDialogElement>('new-dlg'), kind = $<HTMLSelectElement>('new-kind');
  const path = $<HTMLInputElement>('new-path');
  // the vocabulary the project was made for (.opm/init.json); without one, the document's in use
  const vocab = projectVocabulary(state.dir) || vocabularyOf(state.xml && exists(state.xml) ? readText(state.xml) : '') || 'tei';
  let suggested = '';
  const update = () => {
    // a path the user typed stays; a suggested one follows the choices
    if (!path.value || path.value === suggested) path.value = suggested = suggestPath(kind.value);
  };
  kind.onchange = update;
  path.value = ''; update();
  $('new-cancel').onclick = () => dlg.close('cancel');
  return new Promise(resolve => {
    dlg.returnValue = '';
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'
      ? { kind: kind.value as SkeletonKind | '', vocab, path: path.value.trim() } : null), { once: true });
    dlg.showModal();
    kind.focus();
  });
}

/** Make the transforms use odd, as [transform] odd in opm.toml. */
function useOdd(odd: string): void {
  writeFile('opm.toml', setToml(readText('opm.toml'), 'transform', 'odd', odd));
  // files too: an open opm.toml picks up the change
  emit('files', 'config');
}

async function newFile(): Promise<void> {
  const r = await askNew();
  if (!r || !r.path || r.path.endsWith('/')) return;
  const p = r.path;
  if (exists(p)) return void notify('Already exists', ' exists already.', p);
  let text = '';
  if (r.kind) {
    const sk = skeleton(r.kind, r.vocab);
    text = sk.text;
    // the ODD names its stylesheet: point it at the one beside it with the same name
    if (r.kind === 'odd') text = text.replace(/(<rendition[^>]*\ssource=")[^"]+\.css"/, `$1${base(p).replace(/\.odd$/i, '')}.css"`);
    for (const [q, t] of Object.entries(sk.extra)) if (!exists(q)) writeFile(q, t);
  }
  writeFile(p, text);
  emit('files');
  // a new ODD builds on the stock one: it is made to be used, so the pipeline switches to it
  if (r.kind === 'odd') useOdd(p);
  trackAdded([{ path: p, odd: r.kind === 'odd' || /\.odd$/i.test(p) }], 'new');
  openFile(p);
}

/** Ask for the name of a folder to make inside parent. */
async function newFolder(parent: string): Promise<void> {
  const name = (await ask({ title: 'New folder', text: `Name of the folder to create in ${parent}.`, ok: 'Create', input: '' }))?.trim();
  if (!name) return;
  const p = normPath(parent + '/' + name);
  if (!p.startsWith(parent + '/')) return;
  if (exists(p)) return void notify('Already exists', ' exists already.', p);
  makeDir(p);
  for (let d = p; d; d = dirOf(d).replace(/\/$/, '')) collapsed.delete(d);
  emit('files');
}

export function initExplorer(): void {
  $('new-file').onclick = () => void newFile();
  initMove();
  on(['project', 'files', 'config', 'file', 'source'], renderTree);
}
