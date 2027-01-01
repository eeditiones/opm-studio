// ── image references in markdown and typst output ──────────────────────────
// Both modes write the reference as the document gave it, relative to the source
// document. opm looks such a file up next to the source, then in a sibling
// images/ folder; the previews resolve and read the files here (imageFiles.ts,
// which needs the Pyodide file system). Which references a run emitted comes
// from opm itself (glue's image_references), not from parsing the output.
import { dirOf } from '../../project/paths.ts';
import { state } from '../../state.ts';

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
