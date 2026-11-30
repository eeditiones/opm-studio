// ── telemetry: a few counts in GoatCounter, nothing personal ──────────────
// Only what the studio is used for: projects created, reopened, documents and
// ODDs added. No file or project names, no cookies, nothing stored here; the
// event names are the whole message. Sent straight to GoatCounter's /count
// endpoint, without its script. Every failure is swallowed: offline, blocked
// or down, the studio carries on as if nothing was sent.
import { GOATCOUNTER } from './config.ts';

/** Local and private hosts are development or a LAN demo: not counted. */
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|.+\.(local|localhost|test))$/;
/** localStorage key that turns counting on anywhere, for testing: set it to "on" in the console. */
export const TEST_KEY = 'opm-telemetry';
const testing = (): boolean => { try { return localStorage.getItem(TEST_KEY) === 'on'; } catch { return false; } };
const enabled = (): boolean => !!GOATCOUNTER && (testing() || (location.protocol === 'https:' && !LOCAL.test(location.hostname)));

/** Count an event, e.g. track('project-new/tei', 'New TEI project'). Never throws, never waits. */
export function track(event: string, title: string = event): void {
  try {
    if (!enabled() || !navigator.onLine) return;
    const q = new URLSearchParams({ p: event, t: title, e: 'true', s: String(screen.width), rnd: Math.random().toString(36).slice(2) });
    if (testing()) console.debug('[telemetry]', event);
    void fetch(`${GOATCOUNTER}?${q}`, { mode: 'no-cors', credentials: 'omit', keepalive: true, cache: 'no-store' }).catch(() => {});
  } catch { /* telemetry must never get in the way */ }
}

/** The kind of a file added to a project, for the counts; '' for kinds not counted. */
export function addedKind(path: string, isOdd: boolean): 'document' | 'odd' | '' {
  if (isOdd) return 'odd';
  return /\.(xml|tei)$/i.test(path) ? 'document' : '';
}

/** Count the documents and ODDs among files just added, one event per kind. */
export function trackAdded(paths: { path: string; odd: boolean }[], how: 'upload' | 'new'): void {
  const n = { document: 0, odd: 0 };
  for (const p of paths) { const k = addedKind(p.path, p.odd); if (k) n[k]++; }
  if (n.document) track(`document-add/${how}`, `Document added (${how})`);
  if (n.odd) track(`odd-add/${how}`, `ODD added (${how})`);
}
