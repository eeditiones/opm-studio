// ── reading the images a markdown or typst output references ───────────────
// The candidate paths come from images.ts; this module touches the Pyodide file
// system through project/fs.ts, so it stays out of the node unit tests.
import { exists, readBytes } from '../../project/fs.ts';
import { imageCandidates } from './images.ts';

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp',
};

/** The project path of a referenced image that exists, next to the source first; '' when none does. */
export function imagePath(href: string): string {
  for (const p of imageCandidates(href)) if (exists(p)) return p;
  return '';
}

/** The bytes of a referenced image, or null when it is not local or not in the project. */
export function readImage(href: string): Uint8Array | null {
  const p = imagePath(href);
  return p ? readBytes(p) : null;
}

/** A data URI for inlining an image into a srcdoc preview; null when it cannot be read. */
export function imageDataUri(href: string): string | null {
  const p = imagePath(href);
  if (!p) return null;
  const mime = MIME[p.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
  const bytes = readBytes(p);
  // btoa takes a binary string; build it in chunks so large images do not blow the stack
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(bin)}`;
}
