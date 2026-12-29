import assert from 'node:assert/strict';
import { test } from 'node:test';
import { syncFootnoteCallLabels, withPagedJs } from '../../src/ui/previews/print.ts';

// The preview frame itself needs a browser; these stand-ins guard the copying
// logic that the frame runs after each layout pass.
class FakeElement {
  private readonly attrs = new Map<string, string>();
  constructor(attrs: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v);
  }
  getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
}

function fakeRoot(elements: FakeElement[]): ParentNode {
  return {
    querySelectorAll: (selector: string) =>
      selector === '[data-footnote-call]'
        ? elements.filter(e => e.getAttribute('data-footnote-call') !== null)
        : [],
    querySelector: (selector: string) => {
      const m = /^\[data-footnote-marker="(.*)"\]$/.exec(selector);
      return m ? elements.find(e => e.getAttribute('data-footnote-marker') === m[1]) ?? null : null;
    },
  } as unknown as ParentNode;
}

test('syncFootnoteCallLabels copies the label onto the call anchor', () => {
  const call = new FakeElement({ 'data-footnote-call': 'r1', class: 'footnote' });
  const marker = new FakeElement({ 'data-footnote-marker': 'r1', 'data-n': 'a' });
  syncFootnoteCallLabels(fakeRoot([call, marker]));
  assert.equal(call.getAttribute('data-n'), 'a');
});

test('syncFootnoteCallLabels copies data-range for lemma ranges', () => {
  const call = new FakeElement({ 'data-footnote-call': 'r2' });
  const marker = new FakeElement({ 'data-footnote-marker': 'r2', 'data-n': 'b', 'data-range': 'end' });
  syncFootnoteCallLabels(fakeRoot([call, marker]));
  assert.equal(call.getAttribute('data-n'), 'b');
  assert.equal(call.getAttribute('data-range'), 'end');
});

test('syncFootnoteCallLabels leaves unlabelled calls and orphans alone', () => {
  const plain = new FakeElement({ 'data-footnote-call': 'r3' });
  const plainMarker = new FakeElement({ 'data-footnote-marker': 'r3' });
  const orphan = new FakeElement({ 'data-footnote-call': 'r4' });
  syncFootnoteCallLabels(fakeRoot([plain, plainMarker, orphan]));
  assert.equal(plain.getAttribute('data-n'), null);
  assert.equal(plain.getAttribute('data-range'), null);
  assert.equal(orphan.getAttribute('data-n'), null);
});

test('withPagedJs injects the label sync and stays idempotent', () => {
  const html = withPagedJs('<html><body>page</body></html>');
  assert.match(html, /PagedConfig/);
  assert.match(html, /data-footnote-call/);
  assert.equal(withPagedJs(html), html);
});
