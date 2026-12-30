// Takes the screenshots in public/screenshots from a running OPM Studio.
//
//   npm run build && python3 -m http.server 8000     (in the studio folder)
//   npm run screenshots                              (in docs/)
//
// STUDIO=http://localhost:8123/ npm run screenshots  uses another address;
// ONLY=start,workspace takes only some of them.
//
// The screenshots are stored as WebP, which the docs reference; the conversion
// needs cwebp (brew install webp). Without it the PNG is kept and a warning shown.
import { execFileSync } from 'node:child_process';
import { mkdirSync, unlinkSync } from 'node:fs';
import { chromium } from 'playwright';

const STUDIO = process.env.STUDIO || 'http://localhost:8000/';
const ONLY = process.env.ONLY?.split(',');
const OUT = new URL('../public/screenshots/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const SIZE = { width: 1600, height: 900 };

const browser = await chromium.launch();

/** A fresh browser profile with the studio loaded and the tours marked as seen. */
async function studio(size = SIZE) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: 'light' });
  await ctx.addInitScript(() => {
    for (const k of ['opm-tour-start', 'opm-tour-project']) localStorage.setItem(k, '1');
    localStorage.setItem('opm-theme', 'light');
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.warn('  page error:', e.message));
  await p.goto(STUDIO);
  await p.waitForSelector('#start', { state: 'visible', timeout: 180_000 });
  return p;
}

/** Wait until the output is no longer being built, then a little longer for it to paint. */
async function idle(p, ms = 800) {
  await p.waitForFunction(() => !document.querySelector('#dot')?.classList.contains('busy'), null, { timeout: 180_000 });
  await p.waitForTimeout(ms);
}

/** Replace text in the open source editor and scroll to it. */
async function replace(p, from, to) {
  await p.locator('#src .cm-content').evaluate((el, [a, b]) => {
    const v = el.cmTile.root.view;
    const i = v.state.doc.toString().indexOf(a);
    if (i < 0) throw new Error('not found: ' + a);
    v.dispatch({ changes: { from: i, to: i + a.length, insert: b }, selection: { anchor: i } });
    v.dispatch({ effects: v.constructor.scrollIntoView(i, { y: 'center' }) });
    v.scrollDOM.scrollLeft = 0;
  }, [from, to]);
}

async function shot(p, name, opts = {}) {
  if (ONLY && !ONLY.includes(name)) return;
  await p.mouse.move(SIZE.width - 2, SIZE.height - 2); // no hover effects or tooltips
  await p.waitForTimeout(300);
  const png = OUT + name + '.png';
  await p.screenshot({ path: png, ...opts });
  try {
    execFileSync('cwebp', ['-quiet', '-q', '80', png, '-o', OUT + name + '.webp']);
    unlinkSync(png);
    console.log('  ' + name + '.webp');
  } catch {
    console.log('  ' + name + '.png (cwebp not found; convert it to .webp before committing)');
  }
}

async function newTeiProject(p) {
  await p.fill('#new-name', 'my-edition');
  await p.click('#new-cards >> text=TEI');
  await p.click('#new-create');
  await p.waitForSelector('#src .cm-content', { timeout: 180_000 });
  await idle(p);
}

async function openExample(p, title) {
  await p.click(`#ex-cards >> text=${title}`);
  await p.waitForSelector('#src .cm-content', { timeout: 180_000 });
  await idle(p);
}

// ── the tutorial: a new TEI project, edited step by step ──
{
  const p = await studio();
  await newTeiProject(p);
  await shot(p, 'sample');

  await replace(p, 'Helene Moser', '<persName>Helene Moser</persName>');
  await idle(p, 1500);
  await shot(p, 'editor');

  // right-click the name of the element, as the tutorial says; the window is made
  // taller so that the menu has room to open below the line instead of covering it
  await p.setViewportSize({ width: SIZE.width, height: 1700 });
  await p.waitForTimeout(300);
  const name = await p.locator('#src .cm-line', { hasText: 'Helene Moser' }).evaluate(line => {
    const texts = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    for (let n = texts.nextNode(); n; n = texts.nextNode()) {
      const i = n.data.indexOf('persName');
      if (i < 0) continue;
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + 'persName'.length);
      const r = range.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.bottom - 1 };
    }
    throw new Error('no persName in the line');
  });
  await p.mouse.click(name.x, name.y, { button: 'right' });
  const showRule = p.locator('.context-menu button', { hasText: 'Show/add ODD rule' });
  await showRule.hover();
  await p.waitForTimeout(300);
  if (!ONLY || ONLY.includes('show-rule')) {
    // only the element and the top of the menu
    await p.screenshot({ path: OUT + 'show-rule.png', clip: { x: 248, y: name.y - 70, width: 560, height: 180 } });
    console.log('  show-rule.png');
  }
  await showRule.click();
  await p.setViewportSize(SIZE);
  await p.click('dialog[open] >> text="Customize"', { timeout: 60_000 });
  await idle(p);

  const model = p.locator('oddity-model-card').last();
  await model.locator('[aria-label="Add rendition"]').click();
  const css = model.locator('.rendition .cm-content');
  await css.click();
  await p.keyboard.type('font-style: italic; color: #8b0000;');
  await p.keyboard.press('Escape'); // close the suggestions
  await idle(p, 1500);
  await css.scrollIntoViewIfNeeded();
  await shot(p, 'odd-visual');

  await p.click('#oddview button[data-v=source]');
  await p.waitForTimeout(800);
  await p.locator('#src .cm-content').evaluate(el => {
    const v = el.cmTile.root.view;
    v.dispatch({ effects: v.constructor.scrollIntoView(v.state.doc.toString().indexOf('<outputRendition'), { y: 'center' }) });
    v.scrollDOM.scrollLeft = 0;
  });
  await idle(p);
  await shot(p, 'odd-source');

  // the schema side of the same element: a closed list of values for @type
  await p.click('#oddview button[data-v=visual]');
  await p.click('.oddity-switch >> text=Schema');
  const type = p.locator('oddity-schema-panel .att', { has: p.locator('.att-name', { hasText: /^@type$/ }) });
  await type.locator('.att-name').click();
  await type.locator('select[aria-label="value list type"]').selectOption('closed');
  for (const [i, [value, desc]] of [['historical', 'real person'], ['fictional', 'invented']].entries()) {
    await type.locator('[aria-label="Add value"]').click();
    for (const [field, text] of [['.val-ident', value], ['.val-desc', desc]]) {
      await type.locator(field).nth(i).fill(text);
      await type.locator(field).nth(i).blur();
    }
  }
  await idle(p, 1500);
  await shot(p, 'odd-schema');

  // opm.toml: checked and completed from opm's schema
  await p.click('#tree >> text=opm.toml');
  await p.waitForTimeout(800);
  const toml = p.locator('#src .cm-content');
  const original = await toml.evaluate(el => {
    const v = el.cmTile.root.view, t = v.state.doc.toString(), i = t.indexOf('\n', t.indexOf('[transform]')) + 1;
    v.dispatch({ changes: { from: i, insert: '\n' }, selection: { anchor: i } });
    v.focus();
    return t;
  });
  await p.keyboard.type('docu', { delay: 80 });
  await p.waitForSelector('.cm-tooltip-autocomplete');
  await p.waitForTimeout(1500); // the check runs after a pause in typing
  if (!ONLY || ONLY.includes('opm-toml')) {
    await p.screenshot({ path: OUT + 'opm-toml.png', clip: { x: 248, y: 56, width: 800, height: 380 } });
    console.log('  opm-toml.png');
  }
  await p.keyboard.press('Escape');
  await toml.evaluate((el, t) => { const v = el.cmTile.root.view; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } }); }, original);
  await idle(p);

  // the project menu, and the project page with the project saved
  await p.click('#proj-menu');
  await p.waitForSelector('#proj-pop:not([hidden])');
  const box = await p.locator('#proj-pop').boundingBox();
  if (!ONLY || ONLY.includes('project-menu')) {
    await p.screenshot({ path: OUT + 'project-menu.png', clip: { x: 0, y: 0, width: Math.max(520, box.x + box.width + 24), height: box.y + box.height + 24 } });
    console.log('  project-menu.png');
  }
  await p.click('#proj-pop >> text=All projects…');
  await p.waitForSelector('#start', { state: 'visible' });
  await p.setViewportSize({ width: SIZE.width, height: 1600 });
  await p.waitForTimeout(500);
  const inner = await p.locator('.start-inner').boundingBox();
  const top = (await p.locator('.topbar').boundingBox()).height;
  await shot(p, 'start', { clip: { x: inner.x - 40, y: top, width: inner.width + 80, height: inner.y + inner.height - top + 24 } });
  await p.context().close();
}

// ── the editor window: the monograph example laid out for print ──
// (headless Chrome shows no PDFs, so the typst preview would stay blank)
{
  const p = await studio();
  await openExample(p, 'Monograph (TEI)');
  await p.click('#modes button[data-mode=print]');
  await p.waitForFunction(() => /pages/.test(document.querySelector('#status-text')?.textContent ?? ''), null, { timeout: 180_000 });
  await idle(p, 1500);
  await shot(p, 'workspace');
  const pipe = await p.locator('#explorer').boundingBox();
  await shot(p, 'files', { clip: { x: pipe.x, y: pipe.y, width: pipe.width, height: 520 } });
  await p.context().close();
}

// ── a chunked collection: every letter of the correspondence example as one site ──
{
  const p = await studio();
  await openExample(p, 'Correspondence (TEI)');
  await p.click('#modes button[data-mode=chunk]');
  await idle(p);
  await p.click('#scope button[data-s=collection]');
  await p.waitForFunction(() => /^(Chunked|Up to date|Error)/.test(document.querySelector('#status-text')?.textContent ?? ''), null, { timeout: 300_000 });
  await idle(p, 2500);
  await shot(p, 'chunk-collection');
  await p.context().close();
}

await browser.close();
