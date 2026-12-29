// The schema compiled from an example's ODD, from glue.py to the validator the editor uses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadPyodide } from 'pyodide';
import { Grammars, validate } from '@teipublisher/oddity-language-server';
import { WHEEL, wheelBytes, resourceText } from '../wheel.ts';

const py = await loadPyodide();
await py.loadPackage(['micropip', 'lxml', 'pygments', 'platformdirs']);
py.FS.writeFile('/tmp/' + WHEEL, wheelBytes());
await py.runPythonAsync(`
import micropip
await micropip.install(['elementpath>=4.8', 'python-docx>=1.1'])
await micropip.install('emfs:/tmp/${WHEEL}', deps=False)
`);
py.runPython(fs.readFileSync('src/runtime/glue.py', 'utf8'));
const compile = (name, text) => {
  py.FS.mkdirTree('/project/odd');
  py.FS.writeFile(`/project/odd/${name}`, text);
  return JSON.parse(py.globals.get('odd_rng')('/project', `odd/${name}`));
};

const serafin = resourceText('examples/serafin/odd/serafin.odd');
assert.deepEqual(compile('serafin.odd', serafin), { needTei: true });
py.globals.get('install_tei')(new Uint8Array(fs.readFileSync('dist/p5all.xml.gz')));
const start = performance.now();
const { rng } = compile('serafin.odd', serafin);
console.log(`serafin.odd compiled in ${((performance.now() - start) / 1000).toFixed(1)} s`);

const grammar = await new Grammars(async () => rng).get('file:///project/compiled%3A/odd/serafin.odd.rng');
for (const n of ['01', '02']) {
  const letter = resourceText(`examples/serafin/data/letters/serafin${n}.xml`);
  assert.deepEqual(validate(grammar, letter), [], `serafin${n}.xml is valid`);
  const wrong = letter.replace(/<div [^>]*>/, '$&<listPerson/>');
  assert.notEqual(wrong, letter);
  assert.ok(validate(grammar, wrong).length, 'an element the ODD leaves out is an error');
}

const broken = compile('broken.odd', '<TEI><schemaSpec>');
assert.ok(broken.error, 'a broken ODD gives a message');
console.log('broken ODD:', broken.error);
