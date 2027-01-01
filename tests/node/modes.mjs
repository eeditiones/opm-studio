import { loadPyodide } from 'pyodide';
import fs from 'node:fs';
import { WHEEL as w, wheelBytes } from '../wheel.ts';
const py = await loadPyodide();
await py.loadPackage(['micropip','lxml','pygments','platformdirs']);
py.FS.writeFile('/tmp/'+w, wheelBytes());
await py.runPythonAsync(`
import micropip
await micropip.install(['elementpath>=4.8','python-docx>=1.1'])
await micropip.install('emfs:/tmp/${w}', deps=False)
from opm import Project
from lxml import etree
p=Project()
t=etree.fromstring(open('/dev/null').read().encode() or b'<x/>').getroottree()
`);
py.FS.writeFile('/tmp/doc.xml', fs.readFileSync('sample.xml'));
for (const m of ['web','markdown','json','docx','typst','epub']) {
  try { console.log(m, await py.runPythonAsync(`r=p.transform(etree.parse('/tmp/doc.xml'), mode='${m}'); f"{type(r).__name__} {len(r)}"`)); }
  catch (e) { console.log(m, 'FAIL', String(e).split('\n').slice(-2).join(' ')); }
}

// chunked output through glue.py, as the chunk mode calls it
py.runPython(fs.readFileSync('src/runtime/glue.py', 'utf8'));
for (const ex of ['jats', 'shakespeare', 'docbook']) {
  const sample = py.globals.get('copy_example')('/proj-' + ex, ex, true);
  let run;
  try { run = JSON.parse(py.globals.get('chunk')('/proj-' + ex, sample, '/tmp/chunks-' + ex)); }
  catch (e) { console.log('chunk', ex, 'FAIL', String(e).split('\n').slice(-2).join(' ')); process.exitCode = 1; continue; }
  const pages = run.files.filter(f => f.endsWith('.html'));
  if (run.landing !== 'index.html' || pages.length < 2 || !run.files.includes(run.landing)) {
    console.log('chunk', ex, 'FAIL', JSON.stringify(run).slice(0, 300)); process.exitCode = 1;
  } else console.log('chunk', ex, `${pages.length} pages, ${run.files.length} files`);
}

// chunked collection: every XML file in a folder, as the collection scope calls it
{
  const dir = '/proj-docbook';
  const sample = py.globals.get('copy_example')(dir, 'docbook', true);
  const folder = sample.split('/').slice(0, -1).join('/');
  let run;
  try { run = JSON.parse(py.globals.get('chunk_collection')(dir, folder, '/tmp/chunks-collection')); }
  catch (e) { console.log('chunk collection FAIL', String(e).split('\n').slice(-2).join(' ')); process.exitCode = 1; }
  if (run) {
    const pages = run.files.filter(f => f.endsWith('.html'));
    if (run.landing !== 'index.html' || pages.length < 2) {
      console.log('chunk collection FAIL', JSON.stringify(run).slice(0, 300)); process.exitCode = 1;
    } else console.log('chunk collection', `${pages.length} pages, ${run.files.length} files`);
  }
}

// a web page with the assets its template links ([transform.web] assets), as the rendered preview serves it
{
  const sample = py.globals.get('copy_example')('/proj-serafin', 'serafin', true);
  const html = py.globals.get('convert')('/proj-serafin', sample, 'web');
  const site = JSON.parse(py.globals.get('page_site')('/proj-serafin', 'web', 'page.html', html, '/tmp/page-serafin', sample));
  const want = ['assets/letter.css', 'assets/parchment.jpg', 'page.html'];
  if (want.some(f => !site.files.includes(f)) || site.landing !== 'page.html' || !html.includes('assets/letter.css')) {
    console.log('page assets FAIL', JSON.stringify(site)); process.exitCode = 1;
  } else console.log('page assets', site.files.join(', '));
}

// a web page whose document references an image beside it, as the rendered preview serves it:
// the docbook example's quickstart.xml names home-explore.png, which the example does not ship
{
  const dir = '/proj-docbook-page';
  const sample = py.globals.get('copy_example')(dir, 'docbook', true);
  const folder = sample.split('/').slice(0, -1).join('/');
  py.FS.writeFile(dir + '/' + folder + '/home-explore.png', new Uint8Array([137, 80, 78, 71]));
  const html = py.globals.get('convert')(dir, sample, 'web');
  const site = JSON.parse(py.globals.get('page_site')(dir, 'web', 'page.html', html, '/tmp/page-docbook', sample));
  if (!html.includes('home-explore.png') || !site.files.includes('home-explore.png') || site.landing !== 'page.html') {
    console.log('page images FAIL', JSON.stringify(site).slice(0, 300)); process.exitCode = 1;
  } else console.log('page images', site.files.join(', '));
  // opm collects the image urls a run emits; the typst preview feeds them to the
  // compiler instead of parsing the source for them
  for (const mode of ['web', 'typst']) {
    py.globals.get('convert')(dir, sample, mode);
    const refs = JSON.parse(py.globals.get('image_references')());
    if (!refs.includes('home-explore.png')) {
      console.log('image references', mode, 'FAIL', JSON.stringify(refs).slice(0, 200)); process.exitCode = 1;
    } else console.log('image references', mode, refs.length, 'urls');
  }
}

// a page that needs nothing beside it (no template assets, no referenced images) returns null,
// so the preview shows it alone rather than through the service worker
{
  const dir = '/proj-bare-page';
  const sample = py.globals.get('init_project')(dir, 'tei', false);
  // the scaffold declares a theme stylesheet under [transform.web] assets; drop it
  const toml = py.FS.readFile(dir + '/opm.toml', { encoding: 'utf8' });
  py.FS.writeFile(dir + '/opm.toml', toml.replace(/^assets = .*$/m, ''));
  const html = py.globals.get('convert')(dir, sample, 'web');
  const r = py.globals.get('page_site')(dir, 'web', 'page.html', html, '/tmp/page-bare', sample);
  if (r !== undefined && r !== null) {
    console.log('bare page FAIL', String(r).slice(0, 300)); process.exitCode = 1;
  } else console.log('bare page null, as it needs nothing beside it');
}

// projects side by side in /projects, as the studio keeps them: each has its own
// `extensions` package, and the one imported first must not shadow the next
{
  const results = [];
  for (const ex of ['serafin', 'escher']) {
    const dir = '/projects/' + ex;
    const sample = py.globals.get('copy_example')(dir, ex, true);
    try { results.push(`${ex} ${py.globals.get('convert')(dir, sample, 'web').length}`); }
    catch (e) { results.push(`${ex} FAIL ${String(e).split('\n').slice(-2).join(' ')}`); process.exitCode = 1; }
  }
  console.log('project switch', results.join(', '));
}

// ODD documentation through glue.py, as the ODD editor's Document button calls it
for (const [ex, odd] of [['jats', 'odd/custom.odd'], ['shakespeare', null]]) {
  const dir = '/proj-' + ex;
  const target = odd ?? py.runPython(`next(str(p.relative_to('${dir}')) for p in __import__('pathlib').Path('${dir}').rglob('*.odd'))`);
  const t = performance.now();
  let run = JSON.parse(py.globals.get('document_odd')(dir, target, '/tmp/doc-' + ex));
  if (run.needTei) {
    py.globals.get('install_tei')(new Uint8Array(fs.readFileSync('dist/p5all.xml.gz')));
    run = JSON.parse(py.globals.get('document_odd')(dir, target, '/tmp/doc-' + ex));
  }
  const pages = (run.files ?? []).filter(f => f.endsWith('.html'));
  if (!run.landing || pages.length < 2) { console.log('odd document', target, 'FAIL', JSON.stringify(run).slice(0, 300)); process.exitCode = 1; }
  else console.log('odd document', target, `${pages.length} pages, landing ${run.landing}, ${Math.round(performance.now() - t)} ms`);
}
