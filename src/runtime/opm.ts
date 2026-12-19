// ── typed calls into glue.py ───────────────────────────────────────────────
import type { Mode } from '../config.ts';
import { py } from './pyodide.ts';

export interface Example { name: string; title: string; summary: string }
/** A vocabulary and its display label, e.g. ['tei', 'TEI']. */
export type Vocabulary = [string, string];

const fn = <A extends unknown[], R>(name: string) => (...args: A): R => py.globals.get(name)(...args);

export const ready = () => py !== undefined;
export const listExamples = (): Example[] => JSON.parse(fn<[], string>('list_examples')());
export const listVocabularies = (): Vocabulary[] => JSON.parse(fn<[], string>('list_vocabs')());
/** A profile a new project can switch on; readme is Markdown, empty without one; vocabularies empty for any. */
export interface Profile { name: string; description: string; readme: string; vocabularies: string[] }
export const listProfiles = (): Profile[] => JSON.parse(fn<[], string>('list_profiles')());
export const resetDir = fn<[dir: string], void>('reset_dir');
export const removePath = fn<[path: string], void>('remove_path');
/** Scaffold an empty project; returns its sample document, relative to dir. */
export const initProject = fn<[dir: string, vocabulary: string, templates: boolean, base: boolean, profiles: string[]], string>('init_project');
/** Copy a bundled example; returns its sample document, relative to dir. */
export const copyExample = fn<[dir: string, example: string, templates: boolean, base: boolean], string>('copy_example');

/** Which ODD model handled each element of a document; see odd_trace in glue.py. */
export interface OddTrace {
  /** The ODD that rendered the document: a project path, an absolute one outside the project, or null for opm's default. */
  odd: string | null;
  /** [line, column, element, model key, behaviour, suppressed], both positions 1-based. */
  records: [number, number, string, string | null, string | null, boolean][];
  models: Record<string, { element: string; behaviour?: string; predicate?: string; desc?: string; source?: string }>;
}
export const oddTrace = (root: string, xml: string, mode: Mode): OddTrace =>
  JSON.parse(fn<[string, string, Mode], string>('odd_trace')(root, xml, mode));

/** The ODD that renders root/xml in mode, as OddTrace.odd gives it; '' for opm's packaged default. */
export const renderingOdd = fn<[root: string, xml: string, mode: Mode], string>('rendering_odd');

/** Transform root/xml in the given mode: text for text formats, bytes for epub and docx. */
export function convert(root: string, xml: string, mode: Mode): string | Uint8Array {
  const result = fn<[string, string, Mode], string | { toJs(): Uint8Array }>('convert')(root, xml, mode);
  return typeof result === 'string' ? result : result.toJs();
}


/** An XPath problem of the last convert or chunk; see _checked in glue.py. */
export interface XPathIssue {
  /** compile: skipped when the ODD was compiled; runtime: failed while rendering; hint: missing configuration. */
  kind: 'compile' | 'runtime' | 'hint';
  message: string;
  expression?: string;
  element?: string | null;
  /** For a compile issue: "predicate" or "param <name>". */
  where?: string;
  model?: string | null;
  /** Times it failed, for a runtime issue. */
  count?: number;
  /** The ODD (compile) or document (runtime) it is in, a project path, and the line there. */
  file?: string | null;
  line?: number | null;
  /** For a runtime issue: the project ODD the expression is written in, if found, and the line there. */
  odd?: string | null;
  oddLine?: number | null;
}
const problems = new Map<string, string>();
/** Why opm's ODD compiler would skip expr, '' when it can run it or Python is not loaded yet. */
export function xpathProblem(expr: string): string {
  if (!ready() || !expr.trim()) return '';
  let p = problems.get(expr);
  if (p === undefined) {
    try { p = fn<[string], string>('xpath_problem')(expr); } catch { p = ''; }
    problems.set(expr, p);
  }
  return p;
}
export const xpathIssues = (): XPathIssue[] => JSON.parse(fn<[], string>('xpath_issues')());

export interface ChunkRun { files: string[]; landing: string }
/** Chunk root/xml into HTML pages below the absolute folder out. */
export const chunk = (root: string, xml: string, out: string): ChunkRun => JSON.parse(fn<[string, string, string], string>('chunk')(root, xml, out));

/** Write a web or print page with the assets its template links below out; null when it links none. */
export function pageSite(root: string, mode: Mode, page: string, html: string, out: string): ChunkRun | null {
  const r = fn<[string, Mode, string, string, string], string | undefined>('page_site')(root, mode, page, html, out);
  return r ? JSON.parse(r) : null;
}
/** Build the documentation site for root/odd below out; null when the TEI schema must be installed first. */
export function documentOdd(root: string, odd: string, out: string): ChunkRun | null {
  const r = JSON.parse(fn<[string, string, string], string>('document_odd')(root, odd, out));
  return r.needTei ? null : r;
}
/** Give opm the TEI schema (p5all.xml.gz) it would otherwise download. */
export const installTei = fn<[gz: Uint8Array], void>('install_tei');

/** Text of an ODD shipped with opm, such as teipublisher.odd, or undefined. */
export const packagedOdd = (name: string): string | undefined => fn<[string], string | undefined>('packaged_odd_text')(name) ?? undefined;

export type SkeletonKind = 'odd' | 'css' | 'html' | 'print' | 'typ' | 'xml';
/** The skeleton opm init writes for kind in a project of vocabulary, with the files it needs beside it. */
export const skeleton = (kind: SkeletonKind, vocabulary: string): { text: string; extra: Record<string, string> } =>
  JSON.parse(fn<[string, string], string>('skeleton')(kind, vocabulary));
/** The vocabulary opm init made the project at root for (.opm/init.json); '' when it does not say. */
export const projectVocabulary = fn<[root: string], string>('project_vocabulary');
