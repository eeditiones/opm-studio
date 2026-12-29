// ── which RELAX NG schema an XML file gets, for validation and completion ──
// oddity-language-server decides, as it does in ODDity:
// 1. an RNG in the project named by the file's <?xml-model?>, or by [editor] schema in opm.toml
//    (the latter for documents, not ODDs)
// 2. for ODDs, TEI with TEI Publisher's pb: extensions; for TEI, DocBook and JATS documents,
//    the whole of their schema, from the copy the build puts in dist/schema/
// One step is added here, between the two: when the project's ODD customizes TEI, its TEI
// documents get the schema compiled from that ODD (runtime/oddSchema.ts).
// The worker (runtime/validator.ts) turns any of them into a grammar once and keeps it.
import { DEFAULT_SCHEMA_FILES, isRngModel, publicSchema, schemaFor as choose, xmlModels, type Files } from '@teipublisher/oddity-language-server/edit';
import { PROJECT, possibleAt, projectPath as path, projectUrl, validateText, type Possible, type Problem, type SchemaRef } from '../runtime/validation.ts';
import { oddSchema, type OddSchema } from '../runtime/oddSchema.ts';
import { exists, isOdd, projectFiles, readText } from '../project/fs.ts';
import { on, state } from '../state.ts';

/** Only the head of a text decides its schema: the language server scans this many
   characters for <?xml-model?> PIs and the vocabulary. */
export const SCHEMA_HEAD = 5000;

/** What the editor asks of a document's schema. */
export interface Schema {
  validate(text: string): Promise<Problem[]>;
  complete(text: string, at: number): Promise<Possible | null>;
  /** Which schema this is and why, for the validity pill's tooltip. */
  origin: SchemaOrigin;
}

/** What the pill says about the schema a document is checked against. */
export interface SchemaOrigin {
  /** A project path, or the name of a built-in default schema. */
  label: string;
  /** Where the choice came from. */
  via: 'xml-model' | 'project' | 'odd' | 'default';
  /** Set while a better schema is on its way. */
  note?: string;
  /** Set when the document names a schema OPM Studio cannot load, or the ODD cannot be compiled. */
  warning?: string;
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

/** The built-in defaults by the name the user knows them by. */
const DEFAULT_LABELS: Record<string, string> = {
  odd: 'the TEI Publisher ODD schema',
  tei: 'TEI (tei_all)',
  docbook: 'DocBook',
  jats: 'JATS',
};

/** What the schema at url is called: its path in the project, or a default's name. */
function label(url: string, defaults: Record<string, string>): string {
  if (url.startsWith(PROJECT)) return path(url);
  for (const [name, u] of Object.entries(defaults)) if (u === url) return DEFAULT_LABELS[name] ?? name;
  return url;
}

// The language server skips an <?xml-model?> whose schema it cannot load — a missing
// project file, or a remote schema that is not a published default — without a word.
// This warning makes the skip, and the fallback that follows it, visible.
function schemaWarning(p: string, text: string): string | undefined {
  const problems: string[] = [];
  for (const pi of xmlModels(text)) {
    if (!isRngModel(pi) || !pi.href) continue;
    if (/^(https?|ftp):/i.test(pi.href)) {
      if (!publicSchema(pi.href)) problems.push(`${pi.href}, a remote schema OPM Studio does not know`);
      continue;
    }
    const target = new URL(pi.href, projectUrl(p)).href;
    if (!files.exists(target)) problems.push(`${path(target)}, which is not in the project`);
  }
  return problems.length ? `The document's <?xml-model?> points at ${problems.join(' and ')}.` : undefined;
}

/** Where the worker finds the schema compiled from an ODD: a path no project file has. */
const compiledPath = (odd: string) => `compiled:/${odd}.rng`;
/** The compiled schema in use, kept beside the project's own so that switching documents drops neither. */
let compiled: OddSchema | null = null, compilations = 0;

/** Every RNG in the project, for a project schema's include and externalRef to find, and the compiled one. */
function projectRngs(): Record<string, string> {
  const out: Record<string, string> = {};
  if (compiled?.rng) out[compiledPath(compiled.odd)] = compiled.rng;
  for (const f of projectFiles()) if (/\.rng$/i.test(f)) out[f] = readText(f);
  return out;
}

/** The schema of XML file p, or null when it has none. */
export function schemaFor(p: string, text: string): Schema | null {
  const defs = defaults();
  const choice = choose(projectUrl(p), text, files, defs, [PROJECT]);
  if (!choice) return null;
  const fromOdd = choice.via === 'default' && choice.url === defs.tei && !isOdd(p) ? oddSchema() : null;
  if (fromOdd?.rng && fromOdd !== compiled) { compiled = fromOdd; compilations++; }
  const url = fromOdd?.rng ? projectUrl(compiledPath(fromOdd.odd)) : choice.url;
  const ref: SchemaRef = {
    url,
    ...(url.startsWith(PROJECT) ? { project: { get version() { return `${state.dir}#${generation}#${compilations}`; }, files: projectRngs } } : {}),
  };
  const warning = [schemaWarning(p, text), fromOdd?.error && `${fromOdd.odd} could not be compiled to a schema: ${fromOdd.error}.`].filter(Boolean).join(' ');
  const note = fromOdd && !fromOdd.rng && !fromOdd.error ? `The schema of ${fromOdd.odd} is being compiled and will replace it.` : '';
  return {
    validate: t => validateText(ref, t),
    complete: (t, at) => possibleAt(ref, t, at),
    origin: {
      ...(fromOdd?.rng ? { label: `the schema compiled from ${fromOdd.odd}`, via: 'odd' as const } : { label: label(choice.url, defs), via: choice.via }),
      ...(note ? { note } : {}), ...(warning ? { warning } : {}),
    },
  };
}
