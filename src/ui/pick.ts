// ── pick mode: point at the HTML preview to find the ODD rule behind it ──────
// opm marks what a model outputs with a class like tei-speaker2: elementSpec
// speaker, model #2. While pick mode is on, the marked element under the mouse
// is outlined in the preview; the up and down arrows move the outline to the
// enclosing rules and back, a click (or Enter) opens the chosen model in the
// visual ODD editor, a right click lists the rules nested at that point.
import { parseOdd } from '@teipublisher/odd-editor/model';
import { base, dirOf, exists, normPath, readText } from '../project/fs.ts';
import { packagedOdd, ready, renderingOdd } from '../runtime/opm.ts';
import { on, state } from '../state.ts';
import { notify } from './dialog.ts';
import { $, el } from './dom.ts';
import { customize, reveal } from './oddRule.ts';

/** One ODD of the chain that renders the document: the project's, then the ones it inherits from. */
interface Level {
  /** File name, as schemaSpec/@source names it. */
  name: string;
  /** The project file, or null for an ODD that comes with opm. */
  path: string | null;
  /** Number of models of each elementSpec. */
  specs: Map<string, number>;
}

/** A marked element of the preview: the model that made it. */
interface Mark {
  el: Element;
  ident: string;
  /** Model number within the elementSpec; undefined when the class names the spec only. */
  n?: number;
  /** The ODD that defines the model; undefined when no ODD of the chain does. */
  level?: Level;
}

const PICKABLE = new Set(['web', 'print', 'chunk']);
let picking = false;
/** The ODD chain for the current document and mode; null until asked for again after a change. */
let chain: { odd: string; levels: Level[] } | null = null;
const attached = new Map<Document, AbortController>();
let menu: HTMLElement | null = null;
/** The preview the mouse is over, to climb to an ancestor with the arrow keys wherever the focus is. */
let hover: { doc: Document; climb: (d: number) => void; chosen: () => Mark | undefined } | null = null;

on(['config', 'files', 'project', 'source'], () => { chain = null; });

export function initPick(): void {
  const b = $('pick');
  b.onclick = () => setPick(!picking);
  // a preview is replaced on every run, and a site frame navigates: attach to each document it loads
  new MutationObserver(records => {
    for (const r of records) for (const n of r.addedNodes) {
      const frames = n instanceof HTMLIFrameElement ? [n] : n instanceof Element ? [...n.querySelectorAll('iframe')] : [];
      frames.forEach(watch);
    }
  }).observe($('out'), { childList: true, subtree: true });
  updatePick();
}

/** Show the pick button for the outputs that are HTML pages, and leave pick mode elsewhere. */
export function updatePick(): void {
  const can = !state.docs && PICKABLE.has(state.mode);
  $('pick').hidden = !can;
  if (!can) setPick(false);
}

function setPick(v: boolean): void {
  picking = v;
  $('pick').setAttribute('aria-pressed', String(v));
  closeMenu();
  if (v) $('out').querySelectorAll('iframe').forEach(f => attach(f));
  else { attached.forEach(a => a.abort()); attached.clear(); }
}

function watch(frame: HTMLIFrameElement): void {
  frame.addEventListener('load', () => attach(frame));
  attach(frame);
}

function attach(frame: HTMLIFrameElement): void {
  if (!picking) return;
  let doc: Document | null = null;
  try { doc = frame.contentDocument; } catch { /* another origin */ }
  // a sandboxed frame (the Markdown preview) gives no document
  if (!doc?.body || attached.has(doc)) return;
  const ctl = new AbortController(), opts = { capture: true, signal: ctl.signal };
  attached.set(doc, ctl);
  const box = doc.createElement('div'), label = doc.createElement('div');
  box.setAttribute('style', 'position:fixed;z-index:2147483647;pointer-events:none;outline:2px solid #2f6fdf;background:rgba(47,111,223,.08);border-radius:2px;display:none');
  label.setAttribute('style', 'position:fixed;z-index:2147483647;pointer-events:none;font:12px/1.5 ui-sans-serif,system-ui,sans-serif;color:#fff;background:#2f6fdf;padding:1px 6px;border-radius:3px;white-space:nowrap;display:none');
  // the cursor tells what a click does: a crosshair over a rule's output, not-allowed elsewhere
  const cursor = doc.createElement('style');
  cursor.textContent = 'html[data-opm-pick] *{cursor:crosshair!important}html[data-opm-pick=none] *{cursor:not-allowed!important}';
  doc.documentElement.append(box, label, cursor);
  ctl.signal.addEventListener('abort', () => {
    box.remove(); label.remove(); cursor.remove(); doc!.documentElement.removeAttribute('data-opm-pick');
    attached.delete(doc!); if (hover?.doc === doc) hover = null;
  });
  const win = doc.defaultView!;
  // marks under the mouse, innermost first, and which of them is chosen: the arrow keys climb to an ancestor
  let marks: Mark[] = [], depth = 0, last: EventTarget | null = null, x = 0, y = 0;

  const hide = () => {
    box.style.display = label.style.display = 'none'; marks = []; if (hover?.doc === doc) hover = null;
    doc.documentElement.removeAttribute('data-opm-pick');
  };
  // over something no rule made: say so beside the mouse, in grey, so a click there is not a surprise
  const none = () => {
    hide();
    doc.documentElement.setAttribute('data-opm-pick', 'none');
    label.replaceChildren('No ODD rule made this · Esc to stop picking');
    Object.assign(label.style, { display: 'block', background: '#6b6f76' });
    const h = label.offsetHeight, w = label.offsetWidth;
    // below and right of the pointer, flipped to the other side where it would run off the page
    label.style.left = Math.max(2, x + 14 + w <= win.innerWidth - 2 ? x + 14 : x - w - 8) + 'px';
    label.style.top = Math.max(2, y + 18 + h <= win.innerHeight - 2 ? y + 18 : y - h - 8) + 'px';
  };
  const draw = () => {
    const m = marks[depth], r = m.el.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    // the chosen rule in bold, with the one below it and two above for orientation
    const from = Math.max(0, depth - 1), to = Math.min(marks.length, depth + 3);
    label.replaceChildren();
    label.style.background = '#2f6fdf';
    doc.documentElement.setAttribute('data-opm-pick', '');
    if (from > 0) label.append('…  ›  ');
    marks.slice(from, to).forEach((x, i) => {
      if (i) label.append('  ›  ');
      const s = doc.createElement('span');
      s.textContent = markLabel(x);
      s.style.cssText = from + i === depth ? 'font-weight:600' : 'opacity:.7';
      label.append(s);
    });
    if (to < marks.length) label.append('  ›  …');
    // say which arrow keys lead somewhere from here
    const keys = [depth < marks.length - 1 && '↑ outer', depth > 0 && '↓ inner'].filter(k => k) as string[];
    if (keys.length) {
      const hint = doc.createElement('span');
      hint.textContent = keys.join('  ');
      hint.style.cssText = 'margin-left:10px;padding:0 5px;border-radius:2px;background:rgba(255,255,255,.2);opacity:.9';
      label.append(hint);
    }
    label.style.display = 'block';
    // above the element, or inside its top when there is no room
    const h = label.offsetHeight, w = label.offsetWidth;
    label.style.top = (r.top >= h + 2 ? r.top - h - 2 : Math.max(0, r.top) + 2) + 'px';
    label.style.left = Math.max(2, Math.min(r.left, win.innerWidth - w - 2)) + 'px';
  };
  const show = (target: EventTarget | null) => {
    const found = marksAt(target);
    if (!found.length) { none(); return; }
    // keep the chosen ancestor while the mouse stays on the same element
    const same = found[0].el === marks[0]?.el;
    marks = found;
    if (!same) depth = 0;
    depth = Math.min(depth, marks.length - 1);
    hover = { doc, climb, chosen: () => marks[depth] };
    draw();
  };
  const climb = (d: number) => {
    if (!marks.length) return;
    depth = Math.max(0, Math.min(marks.length - 1, depth + d));
    draw();
  };
  doc.addEventListener('mousemove', e => { last = e.target; x = e.clientX; y = e.clientY; show(e.target); }, opts);
  doc.addEventListener('mouseleave', hide, opts);
  win.addEventListener('scroll', () => show(last), opts);
  doc.addEventListener('mousedown', e => { closeMenu(); e.preventDefault(); }, opts);
  doc.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    show(e.target);
    const m = marks[depth];
    if (m) void open(m);
  }, opts);
  doc.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    const found = marksAt(e.target), f = frame.getBoundingClientRect();
    if (found.length) openMenu(found, f.left + e.clientX, f.top + e.clientY);
  }, opts);
  doc.addEventListener('keydown', e => { if (climbKey(e)) e.preventDefault(); }, opts);
  doc.addEventListener('keydown', e => { if (e.key === 'Escape') setPick(false); }, opts);
}

/** The marked elements at target, innermost first. */
function marksAt(target: EventTarget | null): Mark[] {
  const levels = oddChain();
  if (!levels) return [];
  const marks: Mark[] = [];
  // the preview's nodes belong to the frame's window, so instanceof Element is false for them
  const start = (target as Node | null)?.nodeType === Node.ELEMENT_NODE ? target as Element : null;
  for (let e = start; e; e = e.parentElement) {
    // opm adds the bare element name too (tei-div beside tei-div2): prefer the class with a model number
    const found = [...e.classList].filter(c => c.startsWith('tei-')).map(c => parseClass(c.slice(4), levels)).filter(m => !!m);
    const m = found.find(m => m.n) ?? found[0];
    if (m) marks.push({ el: e, ...m });
  }
  return marks;
}

/**
 * The elementSpec and model number a class names, with the ODD that defines the model.
 * `div23` is div #23 or div2 #3: the longest ident that one of the ODDs defines wins.
 */
function parseClass(rest: string, levels: Level[]): Omit<Mark, 'el'> | null {
  let best: { ident: string; n?: number } | null = null;
  for (const l of levels) for (const ident of l.specs.keys()) {
    if (best && ident.length <= best.ident.length) continue;
    const tail = rest.slice(ident.length);
    if (rest.startsWith(ident) && (tail === '' || /^[1-9]\d*$/.test(tail))) best = { ident, n: tail ? Number(tail) : undefined };
  }
  if (!best) return null;
  // a spec with models replaces the ones it inherits; one without them leaves them to the ODD below
  const level = levels.find(l => (l.specs.get(best.ident) ?? 0) > 0);
  return { ...best, level };
}

function markLabel(m: Mark): string {
  return m.ident + (m.n ? ` #${m.n}` : '');
}

/** The ODDs that render the current document, from the project's down; null without a project ODD or runtime. */
function oddChain(): Level[] | null {
  if (!ready() || !state.project || !state.xml) return null;
  if (!chain) {
    let odd = '';
    try { odd = renderingOdd(state.dir, state.xml, state.mode); } catch { /* a broken opm.toml: nothing to point at */ }
    chain = { odd, levels: odd && !odd.startsWith('/') && exists(odd) ? levelsFrom(odd) : [] };
  }
  return chain.levels.length ? chain.levels : null;
}

function levelsFrom(odd: string): Level[] {
  const levels: Level[] = [];
  let path: string | null = odd, text: string | undefined = readText(odd), name = base(odd);
  while (text !== undefined && levels.length < 8 && !levels.some(l => l.name === name)) {
    const model = parseOdd(text);
    levels.push({ name, path, specs: new Map(model.elementSpecs.filter(s => s.ident).map(s => [s.ident, s.models.length])) });
    const source = model.meta.source?.split(/\s+/).find(s => s && !/^https?:/.test(s));
    if (!source) break;
    // as opm resolves schemaSpec/@source: beside the ODD, then the ODDs shipped with opm
    const sibling: string | null = path ? normPath(dirOf(path) + source) : null;
    name = base(source);
    if (sibling && exists(sibling)) { path = sibling; text = readText(sibling); }
    else { path = null; text = packagedOdd(name); }
  }
  return levels;
}

async function open(m: Mark): Promise<void> {
  closeMenu();
  const own = chain?.levels[0]?.path;
  if (!m.level || !own) {
    await notify('No model found', `No ODD of this project defines models for <${m.ident}>.`);
    return;
  }
  if (m.level.path) reveal(m.level.path, m.ident, m.n);
  else await customize(own, m.ident, m.level.name, m.n);
}

/** The rules nested at a point of the preview, to pick from; at x, y of the page. */
function openMenu(marks: Mark[], x: number, y: number): void {
  closeMenu();
  menu = el('div', { className: 'menu context-menu' });
  menu.setAttribute('role', 'menu');
  for (const m of marks) {
    const b = el('button', { onclick: () => void open(m) });
    b.setAttribute('role', 'menuitem');
    const where = m.level && m.level !== chain?.levels[0] ? m.level.name : '';
    b.append(el('span', { className: 'nm', textContent: `<${m.ident}>${m.n ? ` · model #${m.n}` : ''}` }), el('span', { className: 'key', textContent: where }));
    menu.append(b);
  }
  menu.addEventListener('keydown', e => {
    const items = [...menu!.querySelectorAll('button')], i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  });
  document.body.append(menu);
  menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = Math.max(8, y + menu.offsetHeight > innerHeight - 8 ? y - menu.offsetHeight : y) + 'px';
  menu.querySelector('button')!.focus();
}

function closeMenu(): void { menu?.remove(); menu = null; }
// after a pick the focus is in Studio, not the preview: Esc there ends pick mode too, unless it is meant for a field or dialog
document.addEventListener('keydown', e => {
  const t = document.activeElement as HTMLElement | null;
  if (!picking || menu || document.querySelector('dialog[open]')
    || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
  if (e.key === 'Escape') setPick(false);
  else if (climbKey(e)) e.preventDefault();
});

/** Up arrow: choose the enclosing rule; down arrow: back towards the innermost. True when the key was used. */
function climbKey(e: KeyboardEvent): boolean {
  if (!hover || e.altKey || e.ctrlKey || e.metaKey) return false;
  if (e.key === 'ArrowUp') hover.climb(1);
  else if (e.key === 'ArrowDown') hover.climb(-1);
  else if (e.key === 'Enter') { const m = hover.chosen(); if (m) void open(m); }
  else return false;
  return true;
}
document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target as Node)) closeMenu(); }, true);
addEventListener('blur', () => { if (menu && !menu.contains(document.activeElement)) closeMenu(); });
