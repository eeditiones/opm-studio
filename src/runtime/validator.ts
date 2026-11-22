// ── schema worker: oddity-language-server validates XML and completes it, off the page's thread ─
// Turning a large RNG into a grammar takes the better part of a second, and a
// pass over a long document up to a tenth; on the page either would stall typing.
import { Grammars, possibleAt, validate, type Possible, type Problem } from '@teipublisher/oddity-language-server';
import { PROJECT, projectPath, projectUrl } from './validation.ts';

/**
 * Ask about the grammar of the RNG at url. `files` (every RNG in the project, by path)
 * comes along when project files may have changed since they were last sent.
 */
export type ValidatorRequest =
  | { type: 'validate'; id: number; url: string; files?: Record<string, string>; text: string }
  | { type: 'possible'; id: number; url: string; files?: Record<string, string>; text: string; at: number };
export type ValidatorMessage =
  | { type: 'result'; id: number; problems: Problem[] }
  | { type: 'possible'; id: number; possible: Possible | null }
  | { type: 'error'; id: number; message: string };

const post = (m: ValidatorMessage) => (self as unknown as Worker).postMessage(m);

/** Project RNGs as last sent; anything else (the default schemas and what they include) is fetched from the site. */
let files: Record<string, string> = {};
const grammars = new Grammars(async url => {
  if (url.href.startsWith(PROJECT)) {
    const path = projectPath(url.href), text = files[path];
    if (text === undefined) throw new Error(`${path} is not in the project`);
    return text;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} could not be loaded: ${r.status}`);
  return r.text();
});

/** Take the project's RNGs, dropping every grammar read from one that changed or went away. */
function update(next: Record<string, string>): void {
  for (const path of new Set([...Object.keys(files), ...Object.keys(next)])) {
    if (files[path] !== next[path]) grammars.invalidate(projectUrl(path));
  }
  files = next;
}

self.onmessage = async ({ data }: MessageEvent<ValidatorRequest>) => {
  try {
    if (data.files) update(data.files);
    const grammar = await grammars.get(data.url);
    if (data.type === 'validate') post({ type: 'result', id: data.id, problems: validate(grammar, data.text) });
    else post({ type: 'possible', id: data.id, possible: possibleAt(grammar, data.text, data.at) });
  } catch (err) {
    post({ type: 'error', id: data.id, message: err instanceof Error ? err.message : String(err) });
  }
};
