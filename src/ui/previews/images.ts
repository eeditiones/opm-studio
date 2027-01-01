// ── image references in markdown and typst output ──────────────────────────
// Both modes write the reference as the document gave it, relative to the source
// document. opm looks such a file up next to the source, then in a sibling
// images/ folder. Parsing and the candidate paths are pure; reading the files
// themselves is in imageFiles.ts, which needs the Pyodide file system.
import { dirOf } from '../../project/paths.ts';
import { state } from '../../state.ts';

/** The image references in a markdown or typst output, each once, in order of appearance. */
export function imageHrefs(source: string, mode: 'markdown' | 'typst'): string[] {
  const out: string[] = [];
  // markdown: ![](href) or ![](<href with spaces>); typst: image("href", …), with or
  // without the # that code expressions carry outside a block like #figure(...)
  const re = mode === 'markdown' ? /!\[[^\]]*\]\(\s*(?:<([^>]+)>|([^)\s]+))/g : /#?image\(\s*"([^"]+)"/g;
  for (const m of source.matchAll(re)) {
    const href = m[1] ?? m[2];
    if (!out.includes(href)) out.push(href);
  }
  return out;
}

/** Whether a reference names a local file a preview could read, rather than a remote or inline one. */
export function isLocalImage(href: string): boolean {
  return !!href && !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('/');
}

/** The project paths a referenced image could live at: next to the source first, then in its images/ folder. */
export function imageCandidates(href: string): string[] {
  if (!isLocalImage(href) || !state.xml) return [];
  let clean = href.split(/[?#]/)[0];
  try { clean = decodeURIComponent(clean); } catch { /* keep the raw form */ }
  const dir = dirOf(state.xml);
  return [dir + clean, dir + 'images/' + clean];
}
