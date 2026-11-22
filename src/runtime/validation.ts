// ── page side of the schema worker ────────────────────────────────────────
import type { Possible, Problem } from '@teipublisher/oddity-language-server';
import type { ValidatorMessage, ValidatorRequest } from './validator.ts';

export type { Possible, Problem };

/** Project files have URLs below this, for the language server and the worker alike. */
export const PROJECT = 'file:///project/';
export const projectUrl = (path: string) => PROJECT + path.split('/').map(encodeURIComponent).join('/');
/** The project path of url, or '' for a URL outside the project. */
export const projectPath = (url: string) => (url.startsWith(PROJECT) ? decodeURIComponent(url.slice(PROJECT.length)) : '');

type Reply = Extract<ValidatorMessage, { type: 'result' | 'possible' }>;
let worker: Worker | null = null;
let next = 0;
const pending = new Map<number, { resolve: (r: Reply) => void; reject: (e: Error) => void }>();
/** The project files the worker has, so they cross over only after a change. */
let sent: unknown = undefined;

function start(): Worker {
  const w = new Worker(new URL('validator.js', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<ValidatorMessage>) => {
    const p = pending.get(data.id);
    pending.delete(data.id);
    if (!p) return;
    if (data.type !== 'error') p.resolve(data);
    else p.reject(new Error(data.message));
  };
  w.onerror = e => {
    worker = null; sent = undefined; w.terminate();
    for (const p of pending.values()) p.reject(new Error(e.message || 'The schema worker failed to start.'));
    pending.clear();
  };
  return w;
}

type Ask = { type: 'validate'; text: string } | { type: 'possible'; text: string; at: number };

/** Where the worker finds a schema: its URL, and for a project schema the project's RNGs, with a token that changes with them. */
export interface SchemaRef { url: string; project?: { version: unknown; files: () => Record<string, string> } }

function ask(schema: SchemaRef, q: Ask): Promise<Reply> {
  return new Promise<Reply>((resolve, reject) => {
    worker ??= start();
    const id = ++next;
    pending.set(id, { resolve, reject });
    const p = schema.project, fresh = p && p.version !== sent;
    const req: ValidatorRequest = { ...q, id, url: schema.url, ...(fresh ? { files: p.files() } : {}) };
    worker.postMessage(req);
    if (fresh) sent = p.version;
  });
}

/** Check text against the schema. */
export const validateText = (schema: SchemaRef, text: string): Promise<Problem[]> =>
  ask(schema, { type: 'validate', text }).then(r => (r.type === 'result' ? r.problems : []));

/** What the schema allows at position at of text. */
export const possibleAt = (schema: SchemaRef, text: string, at: number): Promise<Possible | null> =>
  ask(schema, { type: 'possible', text, at }).then(r => (r.type === 'possible' ? r.possible : null));
