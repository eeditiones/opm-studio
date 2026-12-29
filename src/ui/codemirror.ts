import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Compartment, type EditorSelection, type Extension, type StateEffect, type Text } from '@codemirror/state';
import { keymap, lineNumbers, Decoration, ViewPlugin, MatchDecorator, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { indentWithTab, toggleComment } from '@codemirror/commands';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { xml, xmlLanguage } from '@codemirror/lang-xml';
import { linter, lintGutter, nextDiagnostic, type Diagnostic } from '@codemirror/lint';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { StreamLanguage } from '@codemirror/language';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { python } from '@codemirror/legacy-modes/mode/python';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { schemaCompletion } from './xmlCompletion.ts';
import { allowedElements, xmlCommands } from './xmlCommands.ts';
import type { Schema, SchemaOrigin } from './xmlSchema.ts';
import { opmTomlCompletion, opmTomlHover, opmTomlProblems } from './tomlAssist.ts';

export const highlightStyle = HighlightStyle.define([
  { tag: [t.tagName, t.angleBracket, t.typeName, t.className, t.keyword], color: 'var(--tag)' },
  { tag: [t.attributeName, t.propertyName], color: 'var(--attr)' },
  { tag: [t.string, t.attributeValue, t.number, t.color, t.unit], color: 'var(--str)' },
  { tag: [t.comment, t.processingInstruction, t.meta], color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [t.atom, t.bool, t.labelName], color: 'var(--accent)' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--panel)', color: 'var(--fg)', fontSize: 'var(--editor-size, 12.5px)' },
  // --editor-* are set on the editor panel by ui/prefs.ts; elsewhere the defaults apply
  '.cm-scroller': { fontFamily: 'var(--editor-font, var(--mono))', lineHeight: 'calc(var(--editor-size, 12.5px) * 1.6)' },
  '.cm-gutters': { backgroundColor: 'var(--panel)', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--accent) 10%, transparent)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--fg)' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--accent) 40%, transparent) !important' },
  '.cm-jinja-expr': { color: 'var(--accent)' },
  '.cm-jinja-stmt': { color: 'var(--attr)', fontWeight: '600' },
  '.cm-jinja-comment': { color: 'var(--muted)', fontStyle: 'italic' },
  // every tooltip: hover (lint messages), autocompletion and its info pane; CodeMirror's own are light
  '.cm-tooltip': { backgroundColor: 'var(--panel)', color: 'var(--fg)', border: '1px solid var(--btn-line)' },
  '.cm-tooltip.cm-tooltip-lint, .cm-tooltip-hover .cm-tooltip-lint': { backgroundColor: 'var(--panel)', color: 'var(--fg)' },
  '.cm-tooltip.cm-completionInfo': { backgroundColor: 'var(--panel)', color: 'var(--fg)' },
  '.cm-toml-hover': { padding: '4px 8px', maxWidth: '420px', lineHeight: '1.45' },
  '.cm-toml-hover .h': { marginBottom: '2px' },
  '.cm-toml-hover .h span': { color: 'var(--muted)' },
  '.cm-diagnostic': { fontFamily: 'var(--sans)' },
  '.cm-diagnostic-error': { borderLeftColor: 'var(--err)' },
});

// template tags are marked on top of whatever base language the template uses
const tagClass = (c: string) => c === '%' ? 'cm-jinja-stmt' : c === '#' ? 'cm-jinja-comment' : 'cm-jinja-expr';
const templateTags = (regexp: RegExp) => {
  const deco = new MatchDecorator({ regexp, decoration: m => Decoration.mark({ class: tagClass(m[0][1]) }) });
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(v: EditorView) { this.decorations = deco.createDeco(v); }
    update(u: ViewUpdate) { this.decorations = deco.updateDeco(u, this.decorations); }
  }, { decorations: p => p.decorations });
};
// Jinja2: {{ }}, {% %}, {# #}
const jinja = templateTags(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|\{#[\s\S]*?#\}/g);
// jinks: [[ ]], [% %], [# #]; in Typst content brackets wrap an expression, [[[ x ]]], so a tag starts at the last [[
const jinks = templateTags(/\[\[(?!\[)[\s\S]*?\]\]|\[%[\s\S]*?%\]|\[#[\s\S]*?#\]/g);

export type EditorKind = 'xml' | 'odd' | 'css' | 'html' | 'jinja' | 'jinks-html' | 'jinks' | 'toml' | 'python' | 'stex' | '';
const tomlLanguage = StreamLanguage.define(toml);
const LANGS: Record<Exclude<EditorKind, ''>, () => Extension[]> = { xml: () => [xml()], odd: () => [xml()], css: () => [css()], html: () => [html(), jinja], jinja: () => [jinja], 'jinks-html': () => [html(), jinks], jinks: () => [jinks], toml: () => [tomlLanguage], python: () => [StreamLanguage.define(python)], stex: () => [StreamLanguage.define(stex)] };

export interface Editor {
  getValue(): string;
  /** Show a new text, without reporting it as an edit and with an undo history of its own. */
  setValue(text: string, kind: EditorKind): void;
  /** Replace the text as an edit, touching only the span that differs so caret and scroll stay put. */
  replace(text: string): void;
  /** Check the XML against this schema after each pause in typing, and complete from it; null for none. */
  useSchema(schema: Schema | null): void;
  /** Check, complete and describe the text as an opm.toml, against opm's schema. */
  useOpmToml(): void;
  /** Select the next problem the check found, after the cursor. */
  nextProblem(): void;
  /** Put the cursor on a 1-based line and column, and bring it into view. */
  goTo(line: number, column?: number): void;
  /** Where the reader stands in the text: scroll position and selection. */
  mark(): ViewMark;
  /** Go back to a mark, if the text is still the one it was taken on. */
  restore(m: ViewMark): void;
}

export interface ViewMark { doc: Text; selection: EditorSelection; scroll: StateEffect<unknown> }

/** How the text shown stands against its schema: not checked, being checked, or the number of problems. */
export type Validity = null | 'checking' | number;

/** How long typing has to pause before the document is checked again. */
const VALIDATE_DELAY = 400;

const editors = new Set<EditorView>();
/** Have the editors measure their lines again, after a font or size change. */
export const remeasureEditors = (): void => editors.forEach(v => v.requestMeasure());

/** How the editors lay out text: spaces per indentation step, and whether long lines wrap. */
export interface Layout { tabSize: number; wrap: boolean }
let layout: Layout = { tabSize: 4, wrap: false };
const layoutConf = new Compartment();
const layoutExt = (l: Layout): Extension => [EditorState.tabSize.of(l.tabSize), indentUnit.of(' '.repeat(l.tabSize)), l.wrap ? EditorView.lineWrapping : []];
/** Lay out the text of all editors so, now and for each text shown later. */
export function setLayout(l: Layout): void {
  layout = l;
  editors.forEach(v => v.dispatch({ effects: layoutConf.reconfigure(layoutExt(l)) }));
}

/** `xmlExtras` gives more extensions for each XML text shown, e.g. context menu entries. */
export function createEditor(parent: HTMLElement, onChange: () => void, onValidity: (v: Validity, origin: SchemaOrigin | null) => void = () => {}, xmlExtras: () => Extension = () => []): Editor {
  const lang = new Compartment(), schemaExt = new Compartment();
  /** A state of its own for each text shown, so undo never reaches back into the one before. */
  const stateFor = (text: string, kind: EditorKind) => EditorState.create({
    doc: text,
    extensions: [
      basicSetup, keymap.of([indentWithTab]),
      // Mod-/ comes with basicSetup; where / takes Shift, as on a German keyboard (⇧7), this one is at hand
      keymap.of([{ key: 'Mod-Shift-7', run: toggleComment, preventDefault: true }]), theme, syntaxHighlighting(highlightStyle),
      lang.of(kind ? LANGS[kind]() : []), schemaExt.of([]), layoutConf.of(layoutExt(layout)),
      kind === 'xml' || kind === 'odd' ? [xmlCommands(), xmlExtras()] : [],
      EditorView.updateListener.of(u => { if (u.docChanged) onChange(); }),
    ],
  });
  const view = new EditorView({ parent, state: stateFor('', '') });
  editors.add(view);
  return {
    getValue: () => view.state.doc.toString(),
    setValue(text, kind) {
      // setState reports no change, so this is not taken for an edit
      view.setState(stateFor(text, kind));
      view.scrollDOM.scrollTop = 0;
      onValidity(null, null);
    },
    useSchema(schema) {
      // no schema: clear what a previous text had, so a stale choice never lingers
      if (!schema) {
        view.dispatch({ effects: schemaExt.reconfigure([]) });
        onValidity(null, null);
        return;
      }
      const check = async (v: EditorView): Promise<Diagnostic[]> => {
        const doc = v.state.doc, text = doc.toString();
        try {
          const found = (await schema.validate(text)).map(p => ({ from: Math.min(p.from, text.length), to: Math.min(p.to, text.length), severity: 'error' as const, message: p.message }));
          // the linter drops what arrives for a document that has changed since; so does the count
          if (view.state.doc === doc) onValidity(found.length, schema.origin);
          return found;
        } catch (e) {
          console.warn('Validation is off:', e);
          if (view.state.doc === doc) onValidity(null, schema.origin);
          return [];
        }
      };
      onValidity('checking', schema.origin);
      view.dispatch({ effects: schemaExt.reconfigure([
        linter(check, { delay: VALIDATE_DELAY }), lintGutter(),
        xmlLanguage.data.of({ autocomplete: schemaCompletion(schema) }),
        // between tags, what may be written is exactly the elements to surround with
        allowedElements.of(async (s, pos) => {
          const r = await schema.complete(s.doc.toString(), pos).catch(() => null);
          return r && !r.inTag ? r.suggestions.filter(x => x.kind === 'element').map(x => ({ name: x.label, detail: x.detail })) : null;
        }),
      ]) });
    },
    useOpmToml() {
      const check = (v: EditorView): Diagnostic[] => {
        const found = opmTomlProblems(v.state.doc.toString());
        // the pill counts errors; unknown keys and old sections are only warnings
        onValidity(found.filter(d => d.severity === 'error').length, null);
        return found;
      };
      onValidity('checking', null);
      view.dispatch({ effects: schemaExt.reconfigure([
        linter(check, { delay: VALIDATE_DELAY }), lintGutter(),
        tomlLanguage.data.of({ autocomplete: opmTomlCompletion }),
        opmTomlHover,
      ]) });
    },
    nextProblem() {
      view.focus();
      nextDiagnostic(view);
    },
    goTo(line, column = 1) {
      const doc = view.state.doc, l = doc.line(Math.min(Math.max(line, 1), doc.lines));
      const pos = l.from + Math.min(Math.max(column - 1, 0), l.length);
      view.focus();
      view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    },
    mark: () => ({ doc: view.state.doc, selection: view.state.selection, scroll: view.scrollSnapshot() }),
    restore(m) {
      if (view.state.doc.eq(m.doc)) view.dispatch({ selection: m.selection, effects: m.scroll });
    },
    replace(text) {
      const old = view.state.doc.toString();
      let from = 0, end = old.length, tail = text.length;
      while (from < end && from < tail && old[from] === text[from]) from++;
      while (end > from && tail > from && old[end - 1] === text[tail - 1]) { end--; tail--; }
      if (from === end && from === tail) return;
      view.dispatch({ changes: { from, to: end, insert: text.slice(from, tail) } });
    },
  };
}

/** Read-only, highlighted view of generated output. */
export function createViewer(parent: HTMLElement, text: string, kind: EditorKind): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [
        EditorState.readOnly.of(true), EditorView.lineWrapping, lineNumbers(), theme, syntaxHighlighting(highlightStyle),
        kind ? LANGS[kind]() : [],
      ],
    }),
  });
}
