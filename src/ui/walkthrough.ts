// ── the hands-on walkthrough: a first change to a project, made by the user ──
// Unlike the tours (tour.ts), which show things and block everything else, this
// guide stays beside the work: a card with instructions, close to where the user is
// working, and an outline around the next thing to use. It never takes the keyboard focus, and looks at the
// files to see whether a step is done.
import { setMode, showFile } from '../actions.ts';
import { exists, oddPath, readText, writeFile } from '../project/fs.ts';
import { addRules, addStyle, ELEMENT, hasRules, modelIndex, nameTagged, styled, tagName, CSS } from '../project/workshop.ts';
import { packagedOdd } from '../runtime/opm.ts';
import { emit, on, state } from '../state.ts';
import { $, el } from './dom.ts';
import { flushOdd, revealOddRule, showLine } from './editor.ts';
import { createWorkshop } from './start.ts';

interface Step {
  title: string;
  text: string;
  /** What to outline; null while there is nothing to point at. */
  target: () => Element | null | undefined;
  /** Where the card goes if there is room: left of the target to keep the output in view, or in the corner. Otherwise to its right. */
  side?: 'left' | 'corner';
  /** Prepare the screen, e.g. show the file the step is about. */
  enter?: () => void;
  /** Whether the user has done it. A step without this is only read. */
  done?: () => boolean;
  /** Go on as soon as it is done; otherwise the user, who may still be typing, clicks Next. */
  auto?: boolean;
  /** Do it for the user. */
  help?: () => void;
}

/** The document and the ODD of the workshop project. */
let xml = '', odd = '';

const wellFormed = (text: string) => !new DOMParser().parseFromString(text, 'application/xml').querySelector('parsererror');
const find = (selector: string) => document.querySelector(selector);
const code = (s: string) => `<code>${s.replace(/</g, '&lt;')}</code>`;

/** The line of the document with the name to mark up, or, without it, with the first marked-up name. */
const nameLine = (): number => {
  const lines = readText(xml).split('\n'), i = lines.findIndex(l => /Helene/.test(l));
  return (i < 0 ? lines.findIndex(l => l.includes('<' + ELEMENT)) : i) + 1;
};
const lineInEditor = () => [...document.querySelectorAll('#src .cm-line')].find(l => l.textContent?.includes('Helene'))
  ?? [...document.querySelectorAll('#src .cm-line')].find(l => l.textContent?.includes('<' + ELEMENT));
const menuItem = (label: string) => [...document.querySelectorAll('.context-menu button')].find(b => b.textContent?.startsWith(label));

/** The card of the model that applies in this output, and in it the field for the CSS or the button that adds it. */
const card = (output: string) => document.querySelectorAll('#oddvis oddity-model-card')[modelIndex(readText(odd), output)];
const rendition = (output: string) => card(output)?.querySelector('.rendition') ?? card(output)?.querySelector('[aria-label="Add rendition"]');

const showName = () => { if (state.file !== xml) showLine(xml, nameLine()); };
const showModel = (output: string) => { revealOddRule(odd, ELEMENT, modelIndex(readText(odd), output) + 1); };

/** Change a file of the project and have every pane pick it up. */
function change(path: string, edit: (text: string) => string): void {
  flushOdd(); // what the user has typed so far counts
  const before = readText(path), after = edit(before);
  if (after === before) return;
  writeFile(path, after);
  emit('files', 'config');
}

/** Copy the rules into the project's ODD if a skipped step has left them out, then add the styling. */
const styleFor = (output: string) => {
  change(odd, text => addStyle(addRules(text, packagedOdd('teipublisher.odd')), output));
  showModel(output);
};

const STEPS: Step[] = [
  {
    title: 'Two letters and a manuscript',
    text: `In the middle is a document in TEI/XML, on the right the web page made from it. Some of its markup already has an effect: a deletion, ${code('<del>')}, is struck through, and the abbreviation <i>Dr.</i> has been expanded. The names are marked up too, but look like the text around them. In the next few minutes you will change that.`,
    target: () => $('p-out'),
    side: 'corner',
    enter: () => { if (state.mode !== 'web') setMode('web'); if (state.file !== xml) showFile(xml); },
  },
  {
    title: 'Mark up a name',
    text: `The owner of the manuscript, Helene Moser, has no markup yet. Select both words of her name, right-click the selection and choose <b>Surround with element…</b> Then type ${code(ELEMENT)} and press Enter.`,
    target: () => find('#src .cm-input-panel') ?? menuItem('Surround') ?? lineInEditor(),
    enter: () => showLine(xml, nameLine()),
    done: () => nameTagged(readText(xml)) && wellFormed(readText(xml)),
    help: () => { change(xml, tagName); showLine(xml, nameLine()); },
  },
  {
    title: 'Find the rule',
    text: `Which rule decides how a name looks? Right-click the word ${code(ELEMENT)} and choose <b>Show/add ODD rule</b>. The rule comes from the default ODD, so OPM Studio asks whether to copy it into your own. Click <b>Customize</b>.`,
    target: () => menuItem('Show/add') ?? lineInEditor(),
    enter: () => { if (state.mode !== 'web') setMode('web'); showName(); },
    done: () => state.file === odd && hasRules(readText(odd)),
    auto: true,
    help: () => { change(odd, text => addRules(text, packagedOdd('teipublisher.odd'))); showModel('web'); },
  },
  {
    title: 'Several models, one winner',
    text: 'This is your ODD. The rules for an element are called <i>models</i>. They are tried from top to bottom, and the first one that fits is used. Most of those above are for special cases, such as names linked to a register. The names in our letters are plain, so the last model applies. Its behaviour, <b>inline</b>, keeps a name within the line of text.',
    target: () => card('web'),
    side: 'left',
    enter: () => { if (state.file !== odd) showModel('web'); },
  },
  {
    title: 'Change how names look',
    text: `Only the styling is missing. At the end of the model, click the <b>+</b> next to <b>Renditions</b> and enter under <b>Rendition CSS</b>:<pre>${CSS}</pre>Watch the output: the rule applies to every name in both letters.`,
    target: () => rendition('web'),
    side: 'left',
    enter: () => { if (state.mode !== 'web') setMode('web'); if (state.file !== odd) showModel('web'); },
    done: () => styled(readText(odd), 'web'),
    help: () => styleFor('web'),
  },
  {
    title: 'The same text on paper',
    text: 'One ODD serves all output formats. Click <b>print</b> to see the letters laid out for printing, and look at the names.',
    target: () => find('#modes [data-mode="print"]'),
    side: 'left',
    done: () => state.mode === 'print',
    auto: true,
    help: () => setMode('print'),
  },
  {
    title: 'A model for print',
    text: `The names are plain again, because the default ODD has a separate model for print, further up in the list. Go back to <b>sample.xml</b>, right-click ${code(ELEMENT)} and choose <b>Show/add ODD rule</b> once more. This time the print model opens. Add the same CSS to it:<pre>${CSS}</pre>`,
    target: () => state.file === xml ? menuItem('Show/add') ?? lineInEditor() : rendition('print') ?? [...document.querySelectorAll<HTMLElement>('#tabs .tab')].find(t => t.dataset.tip === xml),
    side: 'left',
    enter: () => { if (state.mode !== 'print') setMode('print'); },
    done: () => styled(readText(odd), 'print'),
    help: () => styleFor('print'),
  },
  {
    title: 'Well done!',
    text: 'You have marked up a text and changed how it is presented, on the web and on paper. This is the pattern for every other change: find the element, choose the model, adjust it. The project is yours to keep and experiment with.<br><br>To read on, see the <a href="docs/tutorials/first-project" target="_blank" rel="noopener">tutorial</a>, which also shows how to add your own documents, or the <a href="docs/documentation" target="_blank" rel="noopener">documentation</a>.',
    target: () => null,
  },
];

/** Remembered in this browser: the walkthrough was completed, and the candle on the start page has flickered. */
const COMPLETED = 'opm-walkthrough', FLICKERED = 'opm-candle';
const remembered = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
const remember = (key: string) => { try { localStorage.setItem(key, '1'); } catch {} };

let current = -1;
/** Steps finished once stay finished, even if the user goes back or changes something later. */
const finished = new Set<number>();
let ui: { box: HTMLElement; count: HTMLElement; title: HTMLElement; text: HTMLElement; ok: HTMLElement; back: HTMLButtonElement; help: HTMLButtonElement; next: HTMLButtonElement; ring: HTMLElement } | null = null;

const isDone = (i: number) => !STEPS[i].done || finished.has(i);

function build(): NonNullable<typeof ui> {
  const button = (text: string, className: string, onclick: () => void) => el('button', { type: 'button', className, textContent: text, onclick });
  const box = el('section', { id: 'walk' }), head = el('header'), live = el('div', { className: 'walk-body' }), foot = el('footer');
  box.setAttribute('aria-label', 'Hands-on walkthrough');
  live.setAttribute('aria-live', 'polite');
  const count = el('span', { className: 'walk-count' }), title = el('h2'), text = el('div', { className: 'walk-text' }), ok = el('p', { className: 'walk-ok', textContent: '✓ Done' });
  const fold = button('–', 'ibtn', () => {
    const folded = box.classList.toggle('folded');
    fold.textContent = folded ? '+' : '–';
    fold.setAttribute('aria-expanded', String(!folded));
  });
  fold.setAttribute('aria-label', 'Show or hide the instructions'); fold.setAttribute('aria-expanded', 'true');
  const close = button('✕', 'ibtn', stop);
  close.setAttribute('aria-label', 'End the walkthrough');
  const back = button('Back', 'btn', () => go(current - 1));
  const help = button('Do it for me', 'btn', () => {
    const i = current;
    STEPS[i].help?.();
    finished.add(i);
    // the change may have moved the guide on by itself
    if (current === i) { if (STEPS[i].auto) go(i + 1); else renderStep(); }
  });
  const next = button('Next', 'btn primary', () => { if (current === STEPS.length - 1) stop(); else go(current + 1); });
  head.append(count, fold, close);
  live.append(title, text, ok);
  foot.append(back, el('span', { className: 'spacer' }), help, next);
  box.append(head, live, foot);
  const ring = el('div', { id: 'walk-ring' });
  ring.setAttribute('aria-hidden', 'true');
  document.body.append(ring, box);
  return { box, count, title, text, ok, back, help, next, ring };
}

function renderStep(): void {
  if (!ui || current < 0) return;
  const step = STEPS[current], done = isDone(current);
  ui.count.textContent = `Step ${current + 1} of ${STEPS.length}`;
  if (ui.title.textContent !== step.title) { ui.title.textContent = step.title; ui.text.innerHTML = step.text; }
  ui.ok.hidden = !step.done || !done;
  ui.back.hidden = current === 0;
  ui.help.hidden = !step.help || done;
  ui.next.disabled = !done;
  ui.next.textContent = current === STEPS.length - 1 ? 'Done' : 'Next';
}

function go(i: number): void {
  current = i;
  placed = false;
  STEPS[i].enter?.();
  if (STEPS[i].done?.()) finished.add(i);
  if (i === STEPS.length - 1) { remember(COMPLETED); document.body.classList.add('walk-seen'); }
  renderStep();
}

/** Something changed: is the current step done now? */
function check(): void {
  if (!ui || current < 0 || isDone(current) || !STEPS[current].done!()) return;
  const i = current;
  finished.add(i);
  renderStep();
  // after the panes have dealt with the same event
  if (STEPS[i].auto) setTimeout(() => { if (ui && current === i) go(i + 1); });
}

interface Box { left: number; top: number; right: number; bottom: number }
/** What the card must not cover besides its target: whatever the user has just opened. */
const OPENED = '.context-menu, .cm-input-panel, .cm-tooltip, dialog[open]';
/** Distance from the target, the edge of the window, and how far the target may move away before the card follows. */
const GAP = 14, EDGE = 12, FAR = 260;
let placed = false, position: { x: number; y: number } | null = null;
let settled = { key: '', since: 0 };

const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const distance = (a: Box, b: Box) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom));

/** Put the card beside the target. It stays where it is as long as it is near and covers nothing needed: a card that keeps moving is hard to read. */
function place(target: Box | null): void {
  const box = ui!.box, side = STEPS[current].side;
  // on a small screen there is no room beside anything; the style sheet keeps the card at the bottom
  if (innerWidth <= 800) { position = null; box.style.left = box.style.top = ''; box.classList.remove('placed'); return; }
  const w = box.offsetWidth, h = box.offsetHeight, corner = side === 'corner' || current === STEPS.length - 1;
  const maxX = innerWidth - w - EDGE, maxY = innerHeight - h - EDGE;
  const at = (x: number, y: number): Box => ({ left: x, top: y, right: x + w, bottom: y + h });
  const opened = [...document.querySelectorAll(OPENED)].map(e => e.getBoundingClientRect()).filter(r => r.width);
  const blocked = target && !corner ? [target, ...opened] : opened;
  const fits = (p: { x: number; y: number }) => p.x >= EDGE && p.x <= maxX && p.y >= EDGE && p.y <= maxY && !blocked.some(b => overlap(at(p.x, p.y), b));
  if (placed && position && fits(position) && (corner || !target || distance(at(position.x, position.y), target) < FAR)) return;
  if (!target && !corner) return; // e.g. still loading, or scrolled out of sight
  // wait until scrolling has come to rest
  const key = JSON.stringify([current, target, h]), now = performance.now();
  if (key !== settled.key) { settled = { key, since: now }; return; }
  if (now - settled.since < 150) return;

  const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(v, max));
  const spots: { x: number; y: number }[] = [];
  if (target && !corner) {
    // beside a menu, not beside one of its entries
    const t = opened.find(o => overlap(o, target)) ?? target;
    const x = clamp(t.left, maxX), y = clamp((t.top + t.bottom - h) / 2, maxY);
    const right = { x: t.right + GAP, y }, left = { x: t.left - GAP - w, y };
    spots.push(...(side === 'left' ? [left, right] : [right, left]), { x, y: t.bottom + GAP }, { x, y: t.top - GAP - h });
  }
  const last = { x: maxX, y: innerHeight - h - 52 };
  spots.push(last, { x: EDGE, y: maxY }, { x: maxX, y: 60 }, { x: EDGE, y: 60 });
  position = spots.find(fits) ?? last;
  placed = true;
  box.style.left = position.x + 'px'; box.style.top = position.y + 'px';
  box.classList.add('placed');
}

/** Keep the outline on its target, which may scroll, move or appear late; cut off where its pane ends. */
function follow(): void {
  if (!ui) return;
  const t = current < 0 ? null : STEPS[current].target(), r = t?.getBoundingClientRect(), s = ui.ring.style;
  const pane = t?.closest('.pane, #explorer')?.getBoundingClientRect() ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  let seen: Box | null = null; // the part of the target that is in view
  if (r && r.width) {
    const left = Math.max(r.left - 3, pane.left), top = Math.max(r.top - 3, pane.top);
    const width = Math.min(r.right + 3, pane.right) - left, height = Math.min(r.bottom + 3, pane.bottom) - top;
    s.display = width > 0 && height > 0 ? '' : 'none';
    if (width > 0 && height > 0) seen = { left, top, right: left + width, bottom: top + height };
    s.left = left + 'px'; s.top = top + 'px'; s.width = width + 'px'; s.height = height + 'px';
  } else s.display = 'none';
  if (current >= 0 && !document.body.classList.contains('starting')) place(seen);
  requestAnimationFrame(follow);
}

function stop(): void {
  document.body.classList.remove('walking');
  ui?.box.remove(); ui?.ring.remove();
  ui = null; current = -1; position = null;
}

async function start(): Promise<void> {
  stop();
  // set before the project opens, so that the tour of the project view does not start as well
  document.body.classList.add('walking');
  if (!await createWorkshop()) return stop();
  xml = state.xml; odd = oddPath();
  if (!exists(xml) || !exists(odd)) return stop();
  finished.clear();
  ui = build();
  go(0);
  requestAnimationFrame(follow);
}

export function initWalkthrough(): void {
  const button = $<HTMLButtonElement>('start-walk');
  button.onclick = () => { button.disabled = true; void start().finally(() => { button.disabled = false; }); };
  document.body.classList.toggle('walk-seen', remembered(COMPLETED));
  document.body.classList.toggle('candle-new', !remembered(FLICKERED));
  document.querySelector('.candle .flame')!.addEventListener('animationend', () => { remember(FLICKERED); document.body.classList.remove('candle-new'); });
  on(['edit', 'config', 'file', 'files', 'source'], check);
  // another project was opened, or this one closed
  on('project', () => { if (ui) stop(); });
}
