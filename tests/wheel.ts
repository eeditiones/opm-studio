// The opm wheel in dist/, which the page installs, also carries the ODDs and examples the tests read.
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { WHEEL } from '../src/config.ts';

export { WHEEL };
export const wheelBytes = (): Uint8Array => readFileSync(new URL(`../dist/${WHEEL}`, import.meta.url));

let files: Record<string, Uint8Array> | undefined;

/** A file of the opm package, by its path below `opm/resources/`. */
export function resource(path: string): Uint8Array {
  files ??= unzipSync(wheelBytes(), { filter: f => f.name.startsWith('opm/resources/') });
  const f = files['opm/resources/' + path];
  if (!f) throw new Error(`${WHEEL} has no opm/resources/${path}`);
  return f;
}

export const resourceText = (path: string): string => new TextDecoder().decode(resource(path));
