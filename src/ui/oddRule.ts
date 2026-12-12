// ── "Show ODD rule": which model of the ODD handles the element at the cursor
// opm's JSON output records, for each element, the model that processed it and
// where its start tag is in the file. The element at the cursor is looked up
// by that position, and its model opened in the visual ODD editor.
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { addSpec } from '../odd/edit.ts';
import { parseOdd } from '../odd/oddModel.ts';
import { base, dirOf, exists, isSource, normPath, readText, writeFile } from '../project/fs.ts';
import { oddTrace, packagedOdd, ready, type OddTrace } from '../runtime/opm.ts';
import { emit, on, state } from '../state.ts';
import { ask, notify } from './dialog.ts';
import { $ } from './dom.ts';
import { revealOddRule } from './editor.ts';
import { setStatus } from './status.ts';
import { menuEntries, showMenu } from './xmlCommands.ts';

/** One way an element was processed: the model that fired, or null when none matched. */
interface Rule { element: string; key: string | null; behaviour: string | null; suppressed: boolean }

/** An element of the text: its local name and where its start tag begins, 1-based. */
interface Located { name: string; line: number; col: number }

/** The context menu entry, for documents of the project. */
export const oddRuleMenu = menuEntries.of([{ label: 'Show ODD rule', run: (v: EditorView) => showOddRule(v) }]);

// The last trace, kept until the text, the output mode or the project's configuration changes
let cache: { key: string; trace: OddTrace } | null = null;
on(['config', 'files', 'project'], () => { cache = null; });

const channel = () => (state.mode === 'chunk' ? 'web' : state.mode);

async function showOddRule(view: EditorView): Promise<void> {
  const file = state.file;
  if (!ready() || !state.project || !file || !isSource(file)) return;
  const chain = elementsAt(view.state, view.state.selection.main.head);
  if (!chain.length) {
    await notify('No element here', 'Put the cursor in an element to see the ODD rule that handles it.');
    return;
  }
  let trace: OddTrace;
  try {
    trace = await traceFor(file);
  } catch (e) {
    await notify('opm could not process this document', String(e));
    return;
  }
  const lines = byLine(trace);
  let rules: Rule[] = [], at: Located | undefined;
  for (const el of chain) {
    rules = rulesFor(lines, el);
    if (rules.length) { at = el; break; }
  }
  if (!at) {
    await notify('Not in the output', `<${chain[0].name}> is not processed in the ${channel()} output.`);
    return;
  }
  if (at !== chain[0]) {
    const go = await ask({
      title: 'Not processed on its own',
      name: `<${chain[0].name}>`,
      text: ` does not reach the ${channel()} output by itself: the model for the <${at.name}> around it does not process it further. Show that rule?`,
      ok: 'Show rule',
    });
    if (!go) return;
  }
  if (rules.length === 1) await openRule(trace, rules[0]);
  // the same element can be processed more than once, e.g. in different places of the output
  else showMenu(view, rules.map(r => ({ label: ruleLabel(r), run: () => openRule(trace, r) })));
}

/** The trace of the file as it is now, made once per change of text, output mode or configuration. */
async function traceFor(file: string): Promise<OddTrace> {
  const key = [state.project, file, state.mode, readText(file)].join('\n');
  if (cache?.key === key) return cache.trace;
  const status = $('status-text').textContent ?? '', dot = $('dot').className;
  setStatus('Finding the ODD rule…', 'busy');
  await new Promise(r => setTimeout(r, 30)); // let the status paint before opm blocks the page
  try {
    const trace = oddTrace(state.dir, file, state.mode);
    cache = { key, trace };
    return trace;
  } finally {
    setStatus(status, dot.replace(/^dot ?/, '') as Parameters<typeof setStatus>[1]);
  }
}

/** The element at pos and the elements around it, innermost first. */
function elementsAt(s: EditorState, pos: number): Located[] {
  const tree = ensureSyntaxTree(s, s.doc.length, 2000) ?? syntaxTree(s);
  const found: Located[] = [];
  for (let n: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(pos, 1); n; n = n.parent) {
    if (n.name !== 'Element') continue;
    const open = n.getChild('OpenTag') ?? n.getChild('SelfClosingTag'), name = open?.getChild('TagName');
    if (!open || !name) continue;
    const line = s.doc.lineAt(open.from);
    found.push({ name: s.sliceDoc(name.from, name.to).replace(/^.*:/, ''), line: line.number, col: open.from - line.from + 1 });
  }
  return found;
}

type Rec = OddTrace['records'][number];

function byLine(trace: OddTrace): Map<number, Rec[]> {
  const lines = new Map<number, Rec[]>();
  for (const r of trace.records) {
    const list = lines.get(r[0]);
    if (list) list.push(r); else lines.set(r[0], [r]);
  }
  return lines;
}

/** The distinct rules that processed the element. */
function rulesFor(lines: Map<number, Rec[]>, el: Located): Rule[] {
  const same = (lines.get(el.line) ?? []).filter(r => r[2] === el.name);
  if (!same.length) return [];
  // opm counts columns as the XML parser does, which may differ after non-ASCII text: take the nearest start
  const col = same.reduce((best, r) => (Math.abs(r[1] - el.col) < Math.abs(best - el.col) ? r[1] : best), same[0][1]);
  const rules: Rule[] = [];
  for (const [, c, element, key, behaviour, suppressed] of same) {
    // a template model records the element twice
    if (c === col && !rules.some(r => r.key === key)) rules.push({ element, key, behaviour, suppressed });
  }
  return rules;
}

/** The model's number within its elementSpec, from a key like tei-head16. */
function modelNumber(rule: Rule): number | undefined {
  const rest = rule.key?.slice(`tei-${rule.element}`.length);
  return rule.key?.startsWith(`tei-${rule.element}`) && /^[1-9]\d*$/.test(rest!) ? Number(rest) : undefined;
}

function ruleLabel(rule: Rule): string {
  const n = modelNumber(rule);
  const parts = [rule.key ? (n ? `model #${n}` : rule.key) : 'no model', rule.behaviour ?? 'default'];
  if (rule.suppressed) parts.push('suppressed');
  return `<${rule.element}> · ${parts.join(' · ')}`;
}

/** Open the rule's model in the ODD that defines it, copying it into the project ODD first when opm's own ODD does. */
async function openRule(trace: OddTrace, rule: Rule): Promise<void> {
  const { element, key } = rule;
  if (!key) {
    await notify('No model matches', `No model in the ODD matches this <${element}> in the ${channel()} output, so opm processes its content without one.`);
    return;
  }
  const n = modelNumber(rule), source = trace.models[key]?.source;
  const own = trace.odd && !trace.odd.startsWith('/') && exists(trace.odd) ? trace.odd : null;
  if (!source) {
    if (own) reveal(own, element, n);
    else await notify('Defined in opm\'s default ODD', `<${element}> is handled by ${key} of the ODD opm uses when a project names none. Set an ODD in opm.toml to customize it.`);
    return;
  }
  // inherited: from an ODD of the project, as opm resolves schemaSpec/@source, or one that comes with opm
  const sibling = own && normPath(dirOf(own) + source);
  if (sibling && exists(sibling)) { reveal(sibling, element, n); return; }
  if (!own) {
    await notify('Defined in an ODD of opm', `<${element}> is handled by ${key} of ${source}, which comes with opm. This project has no ODD of its own to customize it in.`);
    return;
  }
  await customize(own, element, source, n);
}

/**
 * Open model n of `element`, which opm's own ODD `source` defines, in the project
 * ODD `own`: copy its elementSpec there first, with mode="change", if it has none.
 */
export async function customize(own: string, element: string, source: string, n?: number): Promise<void> {
  const text = readText(own);
  if (!parseOdd(text).elementSpecs.some(s => s.ident === element)) {
    const parent = packagedOdd(source);
    if (!parent) {
      await notify('ODD not found', `<${element}> is handled by a model of ${source}, which was not found.`);
      return;
    }
    const go = await ask({
      title: 'Customize the rule?',
      name: `<${element}>`,
      text: ` is handled by ${n ? `model #${n}` : 'a model'} of ${source}, which comes with opm and cannot be edited. Copy its elementSpec into ${base(own)} to change it there?`,
      ok: 'Customize',
    });
    if (!go) return;
    const added = addSpec(text, element, parent);
    if ('error' in added) { await notify('Could not copy the elementSpec', added.error); return; }
    writeFile(own, added.text);
    emit('config', 'edit');
  }
  reveal(own, element, n);
}

export function reveal(odd: string, ident: string, n?: number): void {
  if (!revealOddRule(odd, ident, n)) void notify('No elementSpec', `${base(odd)} has no <elementSpec ident="${ident}">.`);
}
