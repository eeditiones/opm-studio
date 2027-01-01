import assert from 'node:assert/strict';
import { test } from 'node:test';
import { state } from '../../src/state.ts';
import { imageCandidates, isLocalImage } from '../../src/ui/previews/images.ts';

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
