// ── does an ODD say which elements and attributes a document may use? ─────
// Many ODDs only say how elements are processed. Their schema would be the
// complete TEI all over again, so compiling one is worth it only for the others.
import { dirOf, normPath } from './paths.ts';

const TEI = 'http://www.tei-c.org/ns/1.0';
/** Parts of an ODD that select or change elements, classes, attributes or content. */
const SELECTS = /<(?:[\w.-]+:)?(?:moduleRef|elementRef|classRef|macroRef|dataRef|classSpec|macroSpec|dataSpec|classes|content|attList)[\s/>]|<(?:[\w.-]+:)?elementSpec\s[^>]*\bmode\s*=\s*["']delete["']/;
const SCHEMA_SPEC = /<(?:[\w.-]+:)?schemaSpec\b[^>]*>/;

/** The text without comments and quoted example markup, which only look like declarations. */
const declarations = (odd: string) =>
  odd.replace(/<!--[\s\S]*?-->/g, '').replace(/<((?:[\w.-]+:)?egXML)\b[\s\S]*?<\/\1\s*>/g, '');

const attribute = (tag: string, name: string) =>
  tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`))?.slice(1).find(v => v !== undefined);

/**
 * The ODD at path and those it inherits from within the project, by path, when together
 * they customize TEI; null when they do not. `read` gives a project file's text, if there is one.
 */
export function teiCustomization(path: string, read: (p: string) => string | undefined): Record<string, string> | null {
  const chain: Record<string, string> = {};
  let selects = false;
  const visit = (p: string): void => {
    const text = p in chain ? undefined : read(p);
    if (text === undefined) return;
    chain[p] = text;
    const odd = declarations(text);
    selects ||= SELECTS.test(odd);
    const source = attribute(odd.match(SCHEMA_SPEC)?.[0] ?? '', 'source') ?? '';
    for (const s of source.split(/\s+/)) if (s && !/^[a-z]+:/i.test(s)) visit(normPath(dirOf(p) + s));
  };
  visit(path);
  const spec = declarations(chain[path] ?? '').match(SCHEMA_SPEC)?.[0];
  return spec && (attribute(spec, 'ns') ?? TEI) === TEI && selects ? chain : null;
}
