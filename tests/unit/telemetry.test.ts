import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { track, trackAdded } from '../../src/telemetry.ts';

// the browser globals telemetry.ts reads, set per test
const g = globalThis as Record<string, unknown>;
let sent: string[];
let fetchImpl: (url: string) => Promise<unknown>;

let testing = false;
function page(href: string, online = true): void {
  const url = new URL(href);
  Object.defineProperty(g, 'location', { value: { protocol: url.protocol, hostname: url.hostname }, configurable: true });
  Object.defineProperty(g, 'navigator', { value: { onLine: online }, configurable: true });
  Object.defineProperty(g, 'screen', { value: { width: 1440 }, configurable: true });
  Object.defineProperty(g, 'localStorage', { value: new Map<string, string>([['opm-telemetry', testing ? 'on' : '']]) as unknown, configurable: true });
  (g.localStorage as Record<string, unknown>).getItem = (k: string) => (g.localStorage as Map<string, string>).get(k) ?? null;
}

beforeEach(() => {
  sent = [];
  testing = false;
  fetchImpl = async () => ({});
  g.fetch = (url: string) => { sent.push(url); return fetchImpl(url); };
  page('https://studio.example.org/');
});

test('an event goes to GoatCounter with its name and title, and nothing else about the project', () => {
  track('project-new/tei', 'New tei project');
  assert.equal(sent.length, 1);
  const url = new URL(sent[0]);
  assert.equal(url.origin + url.pathname, 'https://opm.goatcounter.com/count');
  assert.equal(url.searchParams.get('p'), 'project-new/tei');
  assert.equal(url.searchParams.get('t'), 'New tei project');
  assert.equal(url.searchParams.get('e'), 'true');
});

test('nothing is sent offline, from local hosts or over plain http', () => {
  page('https://studio.example.org/', false);
  track('project-reopen');
  for (const href of ['http://localhost:8000/', 'http://192.168.188.88:8000/', 'https://127.0.0.1/', 'http://studio.example.org/', 'https://opm.test/']) {
    page(href);
    track('project-reopen');
  }
  assert.deepEqual(sent, []);
});

test('the opm-telemetry switch in localStorage counts on local hosts too, offline still not', () => {
  testing = true;
  page('http://localhost:8000/');
  const debug = console.debug;
  console.debug = () => {};
  try {
    track('project-reopen');
    page('http://localhost:8000/', false);
    track('project-reopen');
  } finally { console.debug = debug; }
  assert.equal(sent.length, 1);
});

test('a failing request is swallowed', async () => {
  fetchImpl = () => Promise.reject(new TypeError('Failed to fetch'));
  assert.doesNotThrow(() => track('project-reopen'));
  g.fetch = () => { throw new Error('blocked'); };
  assert.doesNotThrow(() => track('project-reopen'));
  await new Promise(r => setTimeout(r, 0)); // an unhandled rejection would fail the run
});

test('added files are counted once per kind, by documents and ODDs', () => {
  trackAdded([
    { path: 'data/a.xml', odd: false }, { path: 'data/b.xml', odd: false },
    { path: 'odd/x.odd', odd: true }, { path: 'templates/a.css', odd: false },
  ], 'upload');
  assert.deepEqual(sent.map(u => new URL(u).searchParams.get('p')), ['document-add/upload', 'odd-add/upload']);
  sent = [];
  trackAdded([{ path: 'templates/a.html.tpl', odd: false }], 'new');
  assert.deepEqual(sent, []);
});
