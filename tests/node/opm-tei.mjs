import { loadPyodide } from 'pyodide';
import { WHEEL, wheelBytes, resource } from '../wheel.ts';
const py = await loadPyodide();
await py.loadPackage(['micropip', 'lxml', 'pygments', 'platformdirs']);
py.FS.writeFile('/tmp/' + WHEEL, wheelBytes());
await py.runPythonAsync(`
import micropip
await micropip.install(['elementpath>=4.8', 'python-docx>=1.1'])
await micropip.install('emfs:/tmp/${WHEEL}', deps=False)
`);
py.FS.writeFile('/tmp/doc.xml', resource('examples/tei-test.xml'));
const out = await py.runPythonAsync(`
import time
t=time.time()
from opm import Project
p = Project()
html = p.transform('/tmp/doc.xml')
print('secs', time.time()-t)
html[:300] if isinstance(html,str) else repr(html[:100])
`);
console.log(out);
