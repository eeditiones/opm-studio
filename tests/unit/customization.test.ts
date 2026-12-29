import assert from 'node:assert/strict';
import { test } from 'node:test';
import { teiCustomization } from '../../src/project/customization.ts';
import { resourceText } from '../wheel.ts';

const odd = (body: string, attrs = 'source="teipublisher.odd"') =>
  `<TEI xmlns="http://www.tei-c.org/ns/1.0"><schemaSpec ident="x" ${attrs}>${body}</schemaSpec></TEI>`;
const customizes = (files: Record<string, string>) => teiCustomization('odd/a.odd', p => files[p]);

test('an ODD that selects modules customizes TEI', () => {
  const files = { 'odd/a.odd': resourceText('examples/serafin/odd/serafin.odd') };
  assert.deepEqual(customizes(files), files);
});

test('an ODD with processing models only does not', () => {
  assert.equal(customizes({ 'odd/a.odd': odd('<elementSpec ident="p" mode="change"><model behaviour="block"/></elementSpec>') }), null);
});

test('comments and quoted examples do not count', () => {
  assert.equal(customizes({ 'odd/a.odd': odd('<!-- <moduleRef key="core"/> --><egXML><attList/></egXML>') }), null);
});

test('a customization is inherited from another ODD in the project', () => {
  const files = { 'odd/a.odd': odd('', 'source="../base/b.odd"'), 'base/b.odd': odd('<moduleRef key="core"/>', 'source="../odd/a.odd"') };
  assert.deepEqual(customizes(files), files);
});

test('other vocabularies and missing ODDs have no TEI schema', () => {
  assert.equal(customizes({ 'odd/a.odd': odd('<elementSpec ident="p" mode="delete"/>', 'ns="http://docbook.org/ns/docbook"') }), null);
  assert.equal(customizes({ 'odd/a.odd': odd('<elementSpec ident="p" mode="delete"/>', 'ns=""') }), null);
  assert.equal(customizes({}), null);
});
