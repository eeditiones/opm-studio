// ── opm.toml: checking, completion and hover from opm's schema ────────────
// The language server's opmToml core does the work; it is quick and needs no
// worker, so it runs on the page.
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import type { Diagnostic } from '@codemirror/lint';
import { hoverTooltip, type EditorView } from '@codemirror/view';
import { checkOpmToml, completeOpmToml, describeOpmToml } from '@teipublisher/oddity-language-server/edit';
import { el } from './dom.ts';

export function opmTomlProblems(text: string): Diagnostic[] {
  return checkOpmToml(text).map(p => ({ from: p.from, to: p.to, severity: p.severity, message: p.message }));
}

const TYPE = { table: 'class', key: 'property', value: 'constant' } as const;

export function opmTomlCompletion(ctx: CompletionContext): CompletionResult | null {
  const r = completeOpmToml(ctx.state.doc.toString(), ctx.pos);
  if (!r || !r.options.length) return null;
  // unasked, only once something is typed, or right after [ or =
  const before = ctx.state.sliceDoc(ctx.state.doc.lineAt(ctx.pos).from, ctx.pos);
  if (!ctx.explicit && r.from === ctx.pos && !/(\[|=\s*|")$/.test(before)) return null;
  return {
    from: r.from,
    to: r.to,
    options: r.options.map((o): Completion => ({
      label: o.label,
      type: TYPE[o.kind],
      detail: o.detail,
      info: o.info,
      apply: (view: EditorView, _c: Completion, from: number, to: number) => {
        view.dispatch({
          changes: { from, to: Math.max(to, r.to), insert: o.apply },
          selection: { anchor: from + (o.cursor ?? o.apply.length) },
          userEvent: 'input.complete',
        });
      },
    })),
  };
}

export const opmTomlHover = hoverTooltip((view, pos) => {
  const h = describeOpmToml(view.state.doc.toString(), pos);
  if (!h) return null;
  return {
    pos: h.from,
    end: h.to,
    create: () => {
      const dom = el('div', { className: 'cm-toml-hover' });
      const head = el('div', { className: 'h' });
      head.append(el('b', { textContent: h.title }), ' ' + h.detail);
      dom.append(head);
      if (h.info) dom.append(el('div', { textContent: h.info }));
      return { dom };
    },
  };
});
