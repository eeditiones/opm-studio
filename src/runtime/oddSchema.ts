// ── the schema the project's ODD describes ────────────────────────────────
// Compiled in the background when a document first needs it, and again after the
// ODD has changed. Nothing is written to the project, so it cannot go out of date.
import { teiCustomization } from '../project/customization.ts';
import { exists, oddPath, readText } from '../project/fs.ts';
import { emit, on, state } from '../state.ts';
import { compileOdd } from './docs.ts';

/** Pause after a change to the ODD before compiling it again. */
const COMPILE_DELAY = 1500;

export interface OddSchema {
  /** The ODD the schema comes from. */
  odd: string;
  /** The RELAX NG schema, once compiled. */
  rng?: string;
  /** Why the ODD could not be compiled. */
  error?: string;
}

/** The last result, and the state of the ODD it belongs to. */
let compiled: (OddSchema & { key: string }) | null = null;
/** The state of the ODD being compiled or about to be. */
let wanted = '';
let timer: ReturnType<typeof setTimeout> | undefined;

/** The project's ODD with its parents, when it customizes TEI, and a key that changes with them. */
function customization(): { odd: string; files: Record<string, string>; key: string } | null {
  const odd = state.project === null ? '' : oddPath();
  const files = odd ? teiCustomization(odd, p => (exists(p) ? readText(p) : undefined)) : null;
  return files && { odd, files, key: JSON.stringify([state.dir, odd, files]) };
}

/**
 * The schema of the project's ODD, or null when it does not customize TEI. While it is
 * being compiled there is neither `rng` nor `error`; a `schema` event tells when it is done.
 */
export function oddSchema(): OddSchema | null {
  const c = customization();
  if (!c) return null;
  if (compiled?.key === c.key) return compiled;
  if (wanted !== c.key) {
    // the first time there is nothing to wait for; later the ODD may still be being typed
    const delay = compiled ? COMPILE_DELAY : 0;
    wanted = c.key;
    clearTimeout(timer);
    timer = setTimeout(() => void compile(c), delay);
  }
  return { odd: c.odd };
}

async function compile({ odd, files, key }: NonNullable<ReturnType<typeof customization>>): Promise<void> {
  let result: { rng?: string; error?: string };
  try { result = { rng: await compileOdd(files, odd) }; }
  catch (e) { result = { error: e instanceof Error ? e.message : String(e) }; }
  // the ODD or the project changed meanwhile: a newer request is on its way
  if (wanted !== key) return;
  wanted = '';
  compiled = { odd, key, ...result };
  if (result.error) console.warn(`${odd} could not be compiled to a schema:`, result.error);
  emit('schema');
}

// Another project, or another ODD, may take its place while a request is waiting
on('project', () => { clearTimeout(timer); wanted = ''; compiled = null; });
