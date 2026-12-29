// ── short guided tours of the start page and the project view, shown once each and on request ──
import { openFile, showFile } from '../actions.ts';
import { DRIVER, DRIVER_CSS } from '../config.ts';
import { exists } from '../project/fs.ts';
import { pipelineFiles } from '../project/pipeline.ts';
import { on, state } from '../state.ts';
import { $ } from './dom.ts';
import { keyLabel } from './xmlCommands.ts';

type Side = 'top' | 'bottom' | 'left' | 'right';
interface Driver { drive(): void; moveNext(): void; isActive(): boolean }
interface Popover { title: string; description: string; side?: Side; onNextClick?: (el: Element | undefined, step: unknown, o: { driver: Driver }) => void }
interface Step { element: string; skipMissingElement?: boolean; popover: Popover; onHighlightStarted?: () => void }
type DriverFn = (opts: Record<string, unknown>) => Driver;

const START = 'opm-tour-start', PROJECT = 'opm-tour-project';

const START_STEPS: Step[] = [
  { element: '#proj-list', popover: { title: 'Your projects', description: 'Projects you worked on are saved in this browser. Open one to continue where you left off.' } },
  { element: '#proj-import', popover: { title: 'Bring a project in', description: 'Import a project exported as a .zip file. In Chromium-based browsers you can also open an existing project folder.' } },
  { element: '#ex-cards', popover: { title: 'Start from an example', description: 'Each example is a complete project with an ODD, templates and sample documents. Click one to open a copy.', side: 'top' } },
  { element: '#new-cards', popover: { title: 'Or create a new project', description: 'Pick the kind of documents you work with. The project gets a stub ODD, templates and a sample document.', side: 'top' } },
  { element: '#profiles-sec', popover: { title: 'Add features', description: 'Profiles add ready-made features, such as a register of people and places. Click Readme to see what each one does.', side: 'top' } },
  { element: '#new-create', popover: { title: 'Create it', description: 'When you are ready, create the project. You can give it a name at the top of this section.', side: 'top' } },
];

const AGAIN: Step = { element: '#tour-btn', popover: { title: 'Take the tour again', description: 'This button in the top bar runs the tour again whenever you like. On the start page it shows that page, in a project it shows the project view.', side: 'bottom' } };

/** Wait for the editor to show the file just opened before the next step points at it. */
const nextAfterRender = (d: Driver) => requestAnimationFrame(() => setTimeout(() => d.moveNext(), 120));

function projectSteps(): Step[] {
  const odd = pipelineFiles().odd, hasOdd = !!odd && exists(odd);
  const oddRow = `#tree .row[data-path="${CSS.escape(odd ?? '')}"]`;
  return [
    { element: '#tree', popover: { title: 'Project files', description: 'All files of the project: XML documents in data/, the ODD and its CSS in odd/, templates in templates/. Click a file to open it in the editor, drag files to move them between folders.', side: 'right' } },
    ...(visible('#tree .row[data-path="opm.toml"]') ? [
      { element: '#tree .row[data-path="opm.toml"]', popover: { title: 'opm.toml', description: 'The central project configuration: all relevant settings can be changed here.', side: 'right' as Side } },
    ] : []),
    ...(visible('#upload') ? [
      { element: '#upload', popover: { title: 'Add your files', description: 'Click to pick files, or drop them anywhere in the window. Each file is automatically placed in the correct folder: XML documents go into data/, ODDs and CSS to odd/, everything else to templates/. Drop onto a folder in the tree to put them there instead.', side: 'right' as Side } },
    ] : []),
    { element: '#pipeline', popover: { title: 'Pipeline', description: 'The files currently used in the transformation: the XML source, the ODD and the template. Click one to open it.', side: 'right' } },
    ...(state.xml && exists(state.xml) ? [
      // going Back from the ODD steps brings the document back into the editor
      { element: '#p-src', onHighlightStarted: () => { if (state.file !== state.xml) showFile(state.xml); }, popover: { title: 'The XML editor', description: `A validating XML editor with schema-aware autocomplete: it knows which elements or attributes are allowed in which position. Errors will be underlined and the badge on top tells you whether the document is valid. Right-click for element commands such as <i>Surround with element</i> (${keyLabel('Mod-e')}). Changes are saved automatically (in the browser, unless you defined a synchronized directory).`, side: 'right' as Side } },
    ] : []),
    ...(hasOdd ? [
      // the ODD's row in the file tree, or its pipeline entry if its folder is folded
      { element: visible(oddRow) ? oddRow : '#pipeline .pipe:nth-of-type(2)', popover: { title: 'Open the ODD', description: 'The ODD describes how each element is rendered as well as the schema rules that apply.', side: 'right' as Side,
        onNextClick: (_e: unknown, _s: unknown, { driver }: { driver: Driver }) => { openFile(odd); nextAfterRender(driver); } } },
      { element: '#p-src', popover: { title: 'Edit the ODD', description: 'An ODD is written in TEI/XML, but because one can easily loose overview, there\'s a visual ODD editor. Use it to create your transformation rules. Changes take effect immediately.', side: 'right' as Side } },
      // offered only by the visual editor, and only for an ODD that describes TEI documents
      { element: '#oddvis:not([hidden]) .oddity-switch', skipMissingElement: true, popover: { title: 'Processing and Schema', description: 'An ODD has two aspects which can be edited here. <b>Processing</b> determines what happens to an element in the output: whether it becomes a heading, a footnote or a link, and how it looks. <b>Schema</b> determines the structure of your XML documents: which elements and attributes exist, and which values they accept.', side: 'right' as Side } },
    ] : []),
    { element: '#modes', popover: { title: 'Choose the output', description: 'Pick the target media: a web page, HTML for print, EPUB, Typst for PDF, and more. Hover over a media type to see what it does.', side: 'bottom' } },
    { element: '#modes [data-mode="chunk"]', popover: { title: 'Build a website', description: 'Website is special: instead of a single page it generates a complete static website based on the configuration given in opm.toml. It can cover just the open document or all documents in the collection.', side: 'bottom' } },
    { element: '#out', popover: { title: 'Preview', description: 'Preview of the transformed content corresponding to the current XML source. Download it from the bar above, or enlarge the preview to the whole window.', side: 'left' } },
    // the picker is offered only for a rendered HTML preview
    ...(visible('#pick') ? [
      { element: '#pick', popover: { title: 'Inspect ODD rules', description: 'Enable the picker and mouse over elements in the preview to see which ODD rules generated which HTML output. Or right click in the XML editor to see which rule would apply to the current element.', side: 'bottom' as Side } },
    ] : []),
    AGAIN,
  ];
}

let lib: Promise<DriverFn> | null = null;
function load(): Promise<DriverFn> {
  if (!lib) {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: DRIVER_CSS }));
    lib = (import(DRIVER) as Promise<{ driver: DriverFn }>).then(m => m.driver).catch(e => { lib = null; throw e; });
  }
  return lib;
}

const visible = (sel: string) => { const e = document.querySelector<HTMLElement>(sel); return !!e && e.offsetParent !== null; };
const seen = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
const markSeen = (key: string) => { try { localStorage.setItem(key, '1'); } catch {} };

let running = false;

async function run(key: string, steps: Step[], done: () => void = () => {}): Promise<void> {
  if (running) return;
  running = true;
  document.body.classList.add('touring');
  try {
    const driver = await load();
    markSeen(key);
    driver({
      steps,
      showProgress: true,
      progressText: '{{current}} of {{total}}',
      popoverClass: 'opm-tour',
      nextBtnText: 'Next',
      prevBtnText: 'Back',
      doneBtnText: 'Done',
      stagePadding: 4,
      stageRadius: 6,
      onDestroyed: () => { running = false; document.body.classList.remove('touring'); done(); },
    }).drive();
  } catch (e) { running = false; document.body.classList.remove('touring'); throw e; }
}

/** The tour for what is on screen: the start page or the open project. */
export function startTour(): Promise<void> {
  if (!state.project || document.body.classList.contains('starting')) {
    // the banner goes once the tour closes, not while it runs: a step may point near it
    return run(START, [...START_STEPS.filter(s => visible(s.element)), AGAIN], () => document.body.classList.add('tour-seen'));
  }
  // the tour may open the ODD; afterwards the editor goes back to the file it showed
  const before = state.file;
  if (state.xml && exists(state.xml) && state.file !== state.xml) showFile(state.xml); // the XML step comes first
  return run(PROJECT, projectSteps(), () => { if (state.project && before && exists(before) && state.file !== before) showFile(before); });
}

/** Run the start page's tour the first time it shows; a failed load just skips it. */
export function maybeStartTour(): void {
  if (!seen(START)) void startTour().catch(() => {});
}

export function initTour(): void {
  document.body.classList.toggle('tour-seen', seen(START));
  const go = () => void startTour().catch(() => {});
  $('start-tour').onclick = go;
  $('tour-btn').onclick = go;
  // the project view's tour, the first time a project is open
  on('project', () => {
    if (state.project && !seen(PROJECT)) setTimeout(() => { if (state.project && !document.body.classList.contains('starting')) go(); }, 600);
  });
}
