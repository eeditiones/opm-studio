// ── which RELAX NG schema an XML file gets, for validation and completion ──
// oddity-language-server decides, as it does in ODDity:
// 1. an RNG in the project named by the file's <?xml-model?>, or by [editor] schema in opm.toml
//    (the latter for documents, not ODDs)
// 2. for ODDs, TEI with TEI Publisher's pb: extensions; for TEI, DocBook and JATS documents,
//    the whole of their schema, from the copy the build puts in dist/schema/
// The worker (runtime/validator.ts) turns either into a grammar once and keeps it.
import { DEFAULT_SCHEMA_FILES, schemaFor as choose, type Files } from '@teipublisher/oddity-language-server/edit';
import { PROJECT, possibleAt, projectPath as path, projectUrl, validateText, type Possible, type Problem, type SchemaRef } from '../runtime/validation.ts';
import { exists, projectFiles, readText } from '../project/fs.ts';
import { on, state } from '../state.ts';

/** What the editor asks of a document's schema. */
export interface Schema {
  validate(text: string): Promise<Problem[]>;
  complete(text: string, at: number): Promise<Possible | null>;
}

/** Goes up whenever project files may have changed, so the worker reads project RNGs afresh. */
let generation = 0;
on(['project', 'files', 'config'], () => generation++);
on('edit', () => { if (/\.rng$/i.test(state.file)) generation++; });

/** Project files by URL below PROJECT; the language server walks up to opm.toml from the document. */
const files: Files = {
  exists: url => !!path(url) && exists(path(url)),
  read: url => (path(url) && exists(path(url)) ? readText(path(url)) : undefined),
};

const defaults = () => Object.fromEntries(
  Object.entries(DEFAULT_SCHEMA_FILES).map(([name, file]) => [name, new URL(`dist/schema/${file}`, document.baseURI).href]));

/** Every RNG in the project, for a project schema's include and externalRef to find. */
function projectRngs(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of projectFiles()) if (/\.rng$/i.test(f)) out[f] = readText(f);
  return out;
}

/** The schema of XML file p, or null when it has none. */
export function schemaFor(p: string, text: string): Schema | null {
  const choice = choose(projectUrl(p), text, files, defaults(), [PROJECT]);
  if (!choice) return null;
  const ref: SchemaRef = {
    url: choice.url,
    ...(choice.url.startsWith(PROJECT) ? { project: { get version() { return `${state.dir}#${generation}`; }, files: projectRngs } } : {}),
  };
  return {
    validate: t => validateText(ref, t),
    complete: (t, at) => possibleAt(ref, t, at),
  };
}
