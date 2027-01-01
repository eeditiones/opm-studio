import { MARKED, MARKED_FOOTNOTE } from '../../config.ts';
import { imageDataUri } from './imageFiles.ts';

interface Marked { parse(src: string): string; use(ext: unknown): Marked }
let marked: Promise<Marked> | null = null;

/** Load the Markdown renderer (with GFM footnotes) from the CDN; called early so the first preview is not delayed. */
export function loadMarked(): Promise<Marked> {
  marked ??= Promise.all([
    import(MARKED) as Promise<{ marked: Marked }>,
    import(MARKED_FOOTNOTE) as Promise<{ default: () => unknown }>,
  ]).then(([m, f]) => m.marked.use(f.default())).catch(e => { marked = null; throw e; });
  return marked;
}

const CSS = 'body{font:15px/1.6 system-ui,sans-serif;max-width:46rem;margin:1.5rem auto;padding:0 1rem;color:#222}pre,code{font-family:ui-monospace,monospace;background:#f3f3f0}pre{padding:.75rem;overflow:auto}blockquote{margin-left:0;padding-left:1rem;border-left:3px solid #ccc;color:#555}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.25rem .5rem}img{max-width:100%}.footnotes{margin-top:2rem;border-top:1px solid #ccc;font-size:.9em}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}';

/** A sandboxed frame showing the rendered Markdown; raw HTML in it stays inert. */
export async function markdownFrame(source: string): Promise<HTMLIFrameElement> {
  const f = document.createElement('iframe');
  f.sandbox.value = '';
  f.srcdoc = `<style>${CSS}</style>` + inlineImages((await loadMarked()).parse(source));
  return f;
}

/**
 * Replace the sources of local images with data URIs read from the project.
 * A srcdoc frame resolves relative URLs against the app's own address, where
 * the project's images do not exist; inlining keeps the frame sandboxed.
 */
function inlineImages(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const img of doc.querySelectorAll('img')) {
    const uri = imageDataUri(img.getAttribute('src') ?? '');
    if (uri) img.setAttribute('src', uri);
  }
  return doc.body.innerHTML;
}
