// ── the hands-on walkthrough: what counts as done, and how to do it for the user ──
// Everything is read from the text of the files, so any route to the right
// result counts. The models are found by what they say, not by their number:
// the ODD that comes with opm may gain or lose some.
import { addSpec, parseOdd, updateSpec, type ElementSpec, type ModelNode } from '@teipublisher/odd-editor/model';

export const ELEMENT = 'persName';
export const CSS = 'font-style: italic; color: #8b0000;';

/** The name the sample leaves without markup, which may be broken over two lines. */
const NAME = /Helene\s+Moser/;
const TAGGED = /<persName\b[^>]*>\s*Helene\s+Moser\s*<\/persName\s*>/;

/** Is the name marked up? */
export const nameTagged = (xml: string): boolean => TAGGED.test(xml.replace(/<!--[\s\S]*?-->/g, ''));

/** Mark up the name; the text comes back unchanged if it is done already or the name is gone. */
export const tagName = (xml: string): string => TAGGED.test(xml) ? xml : xml.replace(NAME, name => `<${ELEMENT}>${name}</${ELEMENT}>`);

const specOf = (odd: string): { spec: ElementSpec; index: number } | null => {
  const { elementSpecs } = parseOdd(odd);
  const index = elementSpecs.findIndex(s => s.ident === ELEMENT && s.models.length > 0);
  return index < 0 ? null : { spec: elementSpecs[index], index };
};

export const hasRules = (odd: string): boolean => !!specOf(odd);

/** Which model applies to a plain name, one without attributes, in the given output; -1 if none does. */
const applies = (models: ModelNode[], output: string): number => models.findIndex(m => !m.predicate?.trim() && (!m.output || m.output === output));

/** The position of that model in the ODD, counted from 0; -1 if there is none. */
export const modelIndex = (odd: string, output: string): number => applies(specOf(odd)?.spec.models ?? [], output);

/** Does that model have styling of its own? */
export const styled = (odd: string, output: string): boolean =>
  !!specOf(odd)?.spec.models[modelIndex(odd, output)]?.renditions.some(r => r.css.trim());

/** Copy the rules for the element from the ODD this one builds on. */
export function addRules(odd: string, parent: string | undefined): string {
  if (hasRules(odd)) return odd;
  const added = addSpec(odd, ELEMENT, parent);
  return 'error' in added ? odd : added.text;
}

/** Give the model that applies in this output the styling, unless it has some. */
export function addStyle(odd: string, output: string): string {
  const found = specOf(odd);
  if (!found || styled(odd, output)) return odd;
  const models = found.spec.models.slice(), i = applies(models, output);
  if (i < 0) return odd;
  models[i] = { ...models[i], renditions: [{ css: CSS }] };
  return updateSpec(odd, found.index, { ...found.spec, models });
}
