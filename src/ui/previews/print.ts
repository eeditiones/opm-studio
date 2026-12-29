// Print HTML → on-screen pages via Paged.js (CSS Paged Media polyfill).
// The script is injected into the preview document only; downloads stay plain HTML.
import { PAGEDJS } from '../../config.ts';

/**
 * Page-sheet chrome. Applied in PagedConfig.after — not as a static <style> in
 * the document — because Paged.js rebuilds the DOM and drops @media screen
 * rules while polishing, so a head/body stylesheet never sticks.
 */
const PREVIEW_CSS = /* css */ `
:root {
  --opm-paged-bg: #efece4;
  --opm-paged-paper: #fff;
  --opm-paged-shadow: 0 1px 2px rgba(31, 29, 26, .10), 0 4px 10px rgba(31, 29, 26, .08), 0 12px 28px rgba(31, 29, 26, .10);
}
@media screen {
  html, body {
    margin: 0 !important;
    max-width: none !important;
    padding: 0 !important;
    background: var(--opm-paged-bg) !important;
  }
  .pagedjs_pages {
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    width: 100% !important;
    margin: 0 auto !important;
  }
  .pagedjs_page {
    background: var(--opm-paged-paper) !important;
    box-shadow: var(--opm-paged-shadow) !important;
    border-radius: 2px;
    margin: 12mm 0 0 !important;
    flex-shrink: 0 !important;
    flex-grow: 0 !important;
  }
  .pagedjs_page:first-of-type { margin-top: 12mm !important; }
  .pagedjs_page:last-of-type { margin-bottom: 12mm !important; }
  .pagedjs_first_page { margin-left: 0 !important; }
}
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  .pagedjs_pages { display: block !important; width: auto !important; zoom: 1 !important; }
  .pagedjs_page {
    box-shadow: none !important;
    border-radius: 0;
    margin: 0 !important;
    break-after: page;
    page-break-after: always;
  }
  .pagedjs_page:last-of-type { break-after: auto; page-break-after: auto; }
}
`;

/** Message the preview frame posts to the app when pagination ends. */
export interface PagedMessage { opmPaged: 'done' | 'error'; pages?: number }

/**
 * Copy a footnote's label attributes onto its call anchor.
 *
 * Paged.js splits each `float: footnote` span into a call anchor left in the
 * running text and a marker element moved to the footnote area — and the
 * anchor copies only the span's classes, not its `data-n` label, nor its
 * `data-range` on lemma ranges. The print stylesheet renders those with
 * `attr(data-n)` on `[data-footnote-call]`, so without this the preview
 * shows a running number where Prince shows the label. The function is
 * injected into the preview document as source (see BOOT below), so it must
 * stay self-contained: no module references, string concatenation rather
 * than template literals.
 */
export function syncFootnoteCallLabels(root: ParentNode): void {
  for (const call of root.querySelectorAll('[data-footnote-call]')) {
    const ref = call.getAttribute('data-footnote-call');
    if (!ref) continue;
    const marker = root.querySelector('[data-footnote-marker="' + ref + '"]');
    if (!marker) continue;
    for (const name of ['data-n', 'data-range']) {
      const value = marker.getAttribute(name);
      if (value !== null) call.setAttribute(name, value);
    }
  }
}

/**
 * Shrink the paged pages to fit the preview frame when it is narrower than a page.
 * Paged.js gives each page a fixed width from the @page size (e.g. A4 ≈ 794px);
 * on a small screen the iframe is narrower and the pages would be cropped.
 * CSS `zoom` reflows the layout, so no wrapper or negative margins are needed.
 * Injected into the preview document as source (see BOOT below), so it must stay
 * self-contained: no module references, string concatenation rather than template literals.
 */
export function fitPagesToWidth(): void {
  var pagesEl = document.querySelector('.pagedjs_pages') as HTMLElement | null;
  var page = document.querySelector('.pagedjs_page') as HTMLElement | null;
  if (!pagesEl || !page) return;
  const pages: HTMLElement = pagesEl;
  // drop a listener from a previous run (Paged.js may re-render and call after again)
  var prev = (window as any).__opmFitPages;
  if (prev) window.removeEventListener('resize', prev);
  // measure the natural page width before any zoom is applied; offsetWidth
  // reports the zoomed width once a zoom is set on an ancestor
  pages.style.zoom = '';
  var natural = page.offsetWidth;
  if (!natural) return;
  var fit = function () {
    var available = document.documentElement.clientWidth;
    var z = available > 0 && natural > available ? available / natural : 1;
    pages.style.zoom = z < 1 ? String(z) : '';
  };
  (window as any).__opmFitPages = fit;
  fit();
  window.addEventListener('resize', fit);
}

/** Inline boot: set PagedConfig, then load the polyfill. */
const BOOT = /* js */ `
window.PagedConfig = {
  auto: true,
  after: function (flow) {
    if (!document.getElementById('opm-paged-preview')) {
      var s = document.createElement('style');
      s.id = 'opm-paged-preview';
      s.textContent = ${JSON.stringify(PREVIEW_CSS)};
      document.head.appendChild(s);
    }
    // labelled calls read their label off the marker; the source is injected
    // so the preview document needs no module loader
    (${syncFootnoteCallLabels.toString()})(document);
    // shrink pages that are wider than the preview frame
    (${fitPagesToWidth.toString()})();
    parent.postMessage({ opmPaged: 'done', pages: flow && flow.total }, '*');
  }
};
`;

const INJECT = [
  `<script>${BOOT}</script>`,
  `<script src="${PAGEDJS}" onerror="parent.postMessage({ opmPaged: 'error' }, '*')"></script>`,
].join('');

/** Warm the CDN (and service-worker) cache so the first print preview is quicker. */
export function prefetchPaged(): void {
  void fetch(PAGEDJS, { mode: 'cors' }).catch(() => {});
}

/**
 * Ensure the print HTML loads Paged.js so @page rules become visible page boxes.
 * Idempotent if the document already includes the polyfill.
 */
export function withPagedJs(html: string): string {
  if (/paged\.polyfill|PagedConfig/i.test(html)) return html;
  if (/<\/body\s*>/i.test(html)) return html.replace(/<\/body\s*>/i, INJECT + '</body>');
  if (/<\/html\s*>/i.test(html)) return html.replace(/<\/html\s*>/i, INJECT + '</html>');
  return html + INJECT;
}
