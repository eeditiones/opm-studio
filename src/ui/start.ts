// ── start screen: new project, examples, saved projects, zip import ───────
import { closeProject, openProject } from '../actions.ts';
import { persistNow } from '../project/autosave.ts';
import { snapshot } from '../project/fs.ts';
import { listDisk, pickFolder, readDisk } from '../project/folder.ts';
import { deleteProject, getProject, listProjects, projectInFolder } from '../project/store.ts';
import { hashBytes, type Baseline } from '../project/syncplan.ts';
import { fromZip, type ProjectFiles } from '../project/zip.ts';
import { copyExample, initProject, listExamples, listProfiles, listVocabularies, type Profile } from '../runtime/opm.ts';
import { on, state } from '../state.ts';
import { confirmDelete, notify } from './dialog.ts';
import { $, el, lastErrorLine } from './dom.ts';
import { markdownFrame } from './previews/markdown.ts';
import { setStatus } from './status.ts';
import { track } from '../telemetry.ts';

export function showStart(on: boolean): void {
  $('start').classList.toggle('on', on);
  // the project's own controls in the top bar would act on a project that is not on screen
  document.body.classList.toggle('starting', on);
  $('start-close').hidden = !state.project;
  if (on) void refreshProjectList();
}

const safe = (n: string) => n.trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
async function uniqueName(want: string): Promise<string> {
  const have = new Set((await listProjects()).map(p => p.name));
  const n = safe(want) || 'project';
  let name = n, i = 2;
  while (have.has(name)) name = n + '-' + i++;
  return name;
}

export async function openSaved(name: string): Promise<void> {
  const p = await getProject(name);
  if (!p) return;
  await openProject(name, p.files, p.meta);
  track('project-reopen', 'Project reopened');
}

/** Create a project and open it. `preset` names it and leaves out what is filled in on the start page. False if it failed. */
async function createProject(kind: 'example' | 'vocab', what: string, preset = ''): Promise<boolean> {
  let ok = false;
  const cards = document.querySelectorAll<HTMLButtonElement>('.card');
  const create = $<HTMLButtonElement>('new-create');
  cards.forEach(c => c.disabled = true); create.disabled = true;
  setStatus('Creating project…', 'busy');
  try {
    const name = await uniqueName(preset || $<HTMLInputElement>('new-name').value || (kind === 'example' ? what : what + '-project'));
    await persistNow(); state.project = null; // the old project is saved; scaffold into a fresh folder
    state.dir = '/projects/' + name;
    const sample = kind === 'example' ? copyExample(state.dir, what, false, false) : initProject(state.dir, what, false, false, preset ? [] : chosenProfiles());
    await openProject(name, snapshot(), { xml: sample });
    track(kind === 'example' ? `project-new/example/${what}` : `project-new/${what}`, kind === 'example' ? `New project from example ${what}` : `New ${what} project`);
    ok = true;
    if (!preset) {
      $<HTMLInputElement>('new-name').value = '';
      document.querySelectorAll<HTMLInputElement>('#profiles input').forEach(i => i.checked = false);
    }
  } catch (err) {
    setStatus('Error', 'err');
    void notify('Could not create the project', lastErrorLine(err));
  }
  cards.forEach(c => c.disabled = false); create.disabled = !vocab;
  return ok;
}

/** A plain TEI project for the hands-on walkthrough, a new one each time. */
export const createWorkshop = (): Promise<boolean> => createProject('vocab', 'tei', 'workshop');

export async function importZip(f: File): Promise<void> {
  try {
    const files = fromZip(new Uint8Array(await f.arrayBuffer()));
    await openProject(await uniqueName(f.name.replace(/\.zip$/i, '')), files);
    track('project-new/zip', 'New project from a zip');
  } catch (err) {
    showStart(true);
    void notify('Could not read the zip', (err as Error).message);
  }
}

/** Open a folder on disk as a project that stays in sync with it. */
async function openFolder(): Promise<void> {
  let dir: FileSystemDirectoryHandle;
  try { dir = await pickFolder(); } catch { return; } // cancelled
  const linked = await projectInFolder(dir);
  if (linked) return openSaved(linked);
  try {
    const disk = await listDisk(dir);
    if (!disk.has('opm.toml')) return void notify('Not an opm project', ' has no opm.toml. Pick a folder created by opm init.', dir.name);
    setStatus('Reading ' + dir.name + '…', 'busy');
    const files: ProjectFiles = {}, sync: Baseline = {};
    for (const [p, f] of disk) {
      const bytes = files[p] = await readDisk(f.handle);
      sync[p] = { hash: hashBytes(bytes), mtime: f.mtime, size: f.size };
    }
    await openProject(await uniqueName(dir.name), files, { folder: dir, sync });
    track('project-new/folder', 'New project from a folder');
    setStatus('Ready');
  } catch (err) {
    setStatus('Error', 'err');
    void notify('Could not open the folder', lastErrorLine(err));
  }
}

let listGen = 0;
async function refreshProjectList(): Promise<void> {
  // overlapping refreshes (e.g. delete + closeProject) must not both append rows
  const gen = ++listGen, projects = await listProjects();
  if (gen !== listGen) return;
  const list = $('proj-list');
  list.replaceChildren();
  for (const { name, updated } of projects) {
    const open = el('button', { className: 'btn', textContent: 'Open', onclick: () => void openSaved(name) });
    const del = el('button', { className: 'btn', textContent: '✕', ariaLabel: 'Delete' });
    del.onclick = async () => {
      if (!await confirmDelete('Delete project?', name, ' will be removed from this browser. Export it first if you want to keep a copy.')) return;
      await deleteProject(name);
      if (state.project === name) closeProject();
      showStart(true);
    };
    const row = el('div', { className: 'item' });
    row.append(el('span', { className: 'nm', textContent: name }), el('small', { textContent: new Date(updated).toLocaleDateString() }), open, del);
    list.append(row);
  }
}

function card(title: string, sub: string, onclick: () => void): HTMLButtonElement {
  const b = el('button', { className: 'card', onclick });
  b.append(el('b', { textContent: title }), el('small', { textContent: sub }));
  return b;
}

const chosenProfiles = () => [...document.querySelectorAll<HTMLInputElement>('#profiles input:checked')].map(i => i.value);

async function showReadme(p: Profile): Promise<void> {
  const dlg = $<HTMLDialogElement>('readme-dlg');
  try {
    $('readme-body').replaceChildren(await markdownFrame(p.readme || `# ${p.name}\n\n${p.description}`));
  } catch (err) {
    return void notify('Could not show the readme', lastErrorLine(err), p.name);
  }
  dlg.showModal();
}

function profileCard(p: Profile): HTMLElement {
  const label = el('label');
  label.append(el('input', { type: 'checkbox', value: p.name }), el('b', { textContent: p.name }), el('small', { textContent: p.description }));
  const readme = el('button', { type: 'button', className: 'readme-link', textContent: 'Readme →', ariaLabel: `Readme of ${p.name}`, onclick: () => void showReadme(p) });
  const c = el('div', { className: 'pcard' });
  c.dataset.vocabularies = p.vocabularies.join(' ');
  c.append(label, readme);
  return c;
}

let vocab = '';
function pickVocab(v: string): void {
  vocab = v;
  document.querySelectorAll<HTMLButtonElement>('#new-cards .card').forEach(c => c.setAttribute('aria-checked', String(c.value === v)));
  $<HTMLButtonElement>('new-create').disabled = false;
  // only the profiles made for this vocabulary; a hidden one is switched off
  let shown = 0;
  document.querySelectorAll<HTMLElement>('#profiles .pcard').forEach(c => {
    const fits = !c.dataset.vocabularies || c.dataset.vocabularies.split(' ').includes(v);
    c.hidden = !fits; shown += Number(fits);
    if (!fits) c.querySelector('input')!.checked = false;
  });
  $('profiles-sec').hidden = !shown;
}

/** Fill the example and vocabulary cards; needs the Python runtime. */
export function renderCards(): void {
  // the ODD documentation example is left out: any ODD has the editor's Document button
  $('ex-cards').replaceChildren(...listExamples().filter(e => e.name !== 'odd').map(e => card(e.title, e.summary, () => void createProject('example', e.name))));
  $('new-cards').replaceChildren(...listVocabularies().map(([v, label]) => {
    const c = card(label, 'stub ODD, templates, sample document', () => pickVocab(v));
    c.value = v; c.setAttribute('role', 'radio');
    return c;
  }));
  $('profiles').replaceChildren(...listProfiles().map(profileCard));
  const first = listVocabularies()[0]?.[0];
  if (first) pickVocab(vocab || first);
}

export function initStart(): void {
  $('start-close').onclick = () => showStart(false);
  $('new-create').onclick = () => { if (vocab) void createProject('vocab', vocab); };
  $('proj-import').onclick = () => $('file-zip').click();
  $('proj-folder').onclick = () => void openFolder();
  $<HTMLInputElement>('file-zip').onchange = e => {
    const input = e.target as HTMLInputElement, f = input.files?.[0];
    input.value = '';
    if (f) void importZip(f);
  };
  on('project', () => showStart(!state.project));
}
