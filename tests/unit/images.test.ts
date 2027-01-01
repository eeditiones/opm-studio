import assert from 'node:assert/strict';
import { test } from 'node:test';
import { state } from '../../src/state.ts';
import { imageCandidates, imageHrefs, isLocalImage } from '../../src/ui/previews/images.ts';

test('markdown image references are found, each once', () => {
  const md = 'text ![title](home-explore.png) more ![](figs/a.png) and again ![](home-explore.png)';
  assert.deepEqual(imageHrefs(md, 'markdown'), ['home-explore.png', 'figs/a.png']);
});

test('markdown references in angle brackets keep their spaces', () => {
  assert.deepEqual(imageHrefs('![](<my image.png>)', 'markdown'), ['my image.png']);
});

test('typst image references are found, with or without options', () => {
  const typ = '#image("demo.png") and #image("fig.png", width: 384pt) and #image("demo.png")';
  assert.deepEqual(imageHrefs(typ, 'typst'), ['demo.png', 'fig.png']);
});

test('typst references inside a block carry no # and are still found', () => {
  const typ = '#figure(\n  image("home-explore.png"),\n  image("fig.png", width: 384pt),\n)';
  assert.deepEqual(imageHrefs(typ, 'typst'), ['home-explore.png', 'fig.png']);
});

test('the template’s own image helper definitions are not references', () => {
  const typ = '#let image(source, ..args) = context { [#std.image(source, ..args)] }';
  assert.deepEqual(imageHrefs(typ, 'typst'), []);
});

test('outputs without images give no references', () => {
  assert.deepEqual(imageHrefs('just text', 'markdown'), []);
  assert.deepEqual(imageHrefs('#let x = 1', 'typst'), []);
});

test('only local references can be read from the project', () => {
  assert.ok(isLocalImage('home-explore.png') && isLocalImage('figs/a.png'));
  assert.ok(!isLocalImage('https://example.com/x.png') && !isLocalImage('data:image/png;base64,x'));
  assert.ok(!isLocalImage('/abs/x.png') && !isLocalImage(''));
});

test('candidates look next to the source first, then in its images/ folder', () => {
  state.xml = 'data/doc/quickstart.xml';
  assert.deepEqual(imageCandidates('home-explore.png'), ['data/doc/home-explore.png', 'data/doc/images/home-explore.png']);
  assert.deepEqual(imageCandidates('figs/a.png?size=large'), ['data/doc/figs/a.png', 'data/doc/images/figs/a.png']);
  assert.deepEqual(imageCandidates('https://example.com/x.png'), []);
  state.xml = '';
  assert.deepEqual(imageCandidates('home-explore.png'), []);
});
