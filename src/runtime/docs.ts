// ── page side of the documentation worker ─────────────────────────────────
import type { DocMessage, DocRequest } from './docworker.ts';
import type { ProjectFiles } from '../project/zip.ts';

export interface DocSite { files: Record<string, Uint8Array>; landing: string }

let worker: Worker | null = null;
let tei: Promise<Uint8Array> | null = null;

/** The TEI schema opm merges customizations onto, served beside the wheel (opm would download it). */
function loadTei(): Promise<Uint8Array> {
  tei ??= fetch(new URL('p5all.xml.gz', import.meta.url)).then(async r => {
    if (!r.ok) throw new Error('The TEI schema (dist/p5all.xml.gz) could not be loaded: ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }).catch(e => { tei = null; throw e; });
  return tei;
}

type Progress = (label: string, done: number, total: number) => void;
/** The worker runs one request at a time: each waits for the one before it. */
let queue: Promise<unknown> = Promise.resolve();

function request(first: DocRequest, progress: Progress): Promise<DocSite> {
  const job = queue.catch(() => {}).then(() => new Promise<DocSite>((resolve, reject) => {
    worker ??= new Worker(new URL('docworker.js', import.meta.url), { type: 'module' });
    const w = worker;
    const send = (req: DocRequest) => w.postMessage(req);
    w.onerror = e => { worker = null; w.terminate(); reject(new Error(e.message || 'The background worker failed to start.')); };
    w.onmessage = async ({ data }: MessageEvent<DocMessage>) => {
      if (data.type === 'progress') progress(data.label, data.done, data.total);
      else if (data.type === 'needTei' && 'odd' in first) {
        progress('Loading the TEI schema…', 0, 0);
        try { send({ ...first, tei: await loadTei() }); } catch (e) { reject(e); }
      }
      else if (data.type === 'done') resolve({ files: data.files, landing: data.landing });
      else if (data.type === 'error') reject(new Error(data.message));
    };
    send(first);
  }));
  queue = job;
  return job;
}

/** Build the documentation site for `odd`, as `opm odd document` does, off the page's thread. */
export const documentOdd = (files: ProjectFiles, odd: string, progress: Progress): Promise<DocSite> => request({ files, odd }, progress);

/** Chunk every XML file directly in `folder`, as `opm chunk <folder>` does, off the page's thread. */
export const chunkCollection = (files: ProjectFiles, folder: string, progress: Progress): Promise<DocSite> => request({ files, folder }, progress);
