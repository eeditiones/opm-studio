import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseOdd } from '@teipublisher/odd-editor/model';
import { addRules, addStyle, CSS, hasRules, modelIndex, nameTagged, styled, tagName } from '../../src/project/workshop.ts';
import { resourceText } from '../wheel.ts';

// the sample and the default ODD come from the wheel, so a change in opm that breaks the walkthrough shows up here
const SAMPLE = resourceText('scaffold/sample/tei.xml');
const PARENT = resourceText('odd/teipublisher.odd');
const EMPTY = `<TEI xmlns="http://www.tei-c.org/ns/1.0"><text><body>
  <schemaSpec ident="custom" start="TEI" source="teipublisher.odd">
  </schemaSpec>
</body></text></TEI>`;
const models = (odd: string) => parseOdd(odd).elementSpecs.find(s => s.ident === 'persName')!.models;

test('the name in the sample can be marked up, once', () => {
  assert.equal(nameTagged(SAMPLE), false);
  const tagged = tagName(SAMPLE);
  assert.equal(nameTagged(tagged), true);
  assert.equal(tagName(tagged), tagged);
});

test('the name counts with attributes or over two lines, but not in a comment or without its end tag', () => {
  assert.equal(nameTagged('<p><persName type="x">Helene\n  Moser</persName></p>'), true);
  assert.equal(nameTagged('<p><!-- <persName>Helene Moser</persName> --></p>'), false);
  assert.equal(nameTagged('<p><persName>Helene Moser</p>'), false);
});

test('without the name, nothing is changed', () => assert.equal(tagName('<p>Nobody</p>'), '<p>Nobody</p>'));

test('the inherited rules are copied, and web and print have models of their own', () => {
  assert.equal(hasRules(EMPTY), false);
  const odd = addRules(EMPTY, PARENT);
  assert.equal(hasRules(odd), true);
  assert.equal(addRules(odd, PARENT), odd);
  assert.equal(modelIndex(odd, 'web'), models(odd).length - 1);
  assert.equal(models(odd)[modelIndex(odd, 'print')].output, 'print');
});

test('styling goes to the model of one output and leaves the others alone', () => {
  const odd = addRules(EMPTY, PARENT), web = addStyle(odd, 'web');
  assert.deepEqual([styled(odd, 'web'), styled(web, 'web'), styled(web, 'print')], [false, true, false]);
  const both = addStyle(web, 'print');
  assert.equal(styled(both, 'print'), true);
  assert.equal(both.split(CSS).length - 1, 2);
  assert.equal(models(both).length, models(odd).length);
  assert.equal(parseOdd(both).xmlError, undefined);
});

test('styling the user entered is kept', () => {
  const odd = addStyle(addRules(EMPTY, PARENT), 'web').replace(CSS, 'color: green;');
  assert.equal(addStyle(odd, 'web'), odd);
});

test('an ODD without the rules, or not well-formed, is left as it is', () => {
  assert.equal(addStyle(EMPTY, 'web'), EMPTY);
  assert.equal(hasRules('<TEI><schemaSpec>'), false);
});
