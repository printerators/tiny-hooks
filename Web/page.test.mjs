// Tests of the page in a simulated browser (jsdom) wired to the real WebAssembly model.
// They need the built site: run Scripts/build-site.sh first, then `npm test`. Without it they are skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'Site');
const built = fs.existsSync(path.join(site, 'model.wasm'));

test('the page, in a simulated browser', { skip: built ? false : 'build the site first: Scripts/build-site.sh' }, async () => {
  const load = file => import(pathToFileURL(path.join(site, file)).href);
  const THREE = await load('vendor/three-0.170.0/build/three.module.min.js');
  const { fetchModel, fetchResources, ModelSession } = await load('runner.js');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (condition, ms = 5000) => { const end = Date.now() + ms; while (!condition() && Date.now() < end) await sleep(20); };

  const server = http.createServer((req, res) => {
    const file = path.join(site, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(site) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;

  try {
    const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
    const pageScript = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
    const markup = html.replace(/<script[\s\S]*?<\/script>/g, '');

    // The model builder is replaced by one that runs the real WebAssembly model in this process
    const url = base + 'model.wasm';
    const [bytes, res] = await Promise.all([fetchModel(url), fetchResources(url)]);
    const session = new ModelSession(await WebAssembly.compile(bytes), res);
    const { catalog } = await session.listParameters();
    const model = catalog.models.find(m => m.name === 'hook');
    const requested = [];
    class ModelBuilder {
      async load() { return { catalog }; }
      async export(name, values) { requested.push([name, values]); return session.export(name, values); }
    }
    const modules = { three: THREE, 'builder.js': { ModelBuilder }, 'apps.js': await load('apps.js') };
    const script = pageScript.replace(/^import\s+([\s\S]*?)\s+from\s+"([^"]+)";?[ \t]*$/gm, (all, what, from) => {
      const name = from === 'three' ? 'three' : from.replace(/^.*\//, '').replace(/\?.*$/, '');
      const star = what.match(/^\*\s+as\s+(\w+)$/);
      return star ? `const ${star[1]} = __m[${JSON.stringify(name)}];` : `const ${what} = __m[${JSON.stringify(name)}];`;
    }) + '\nreturn { parseStl, values: () => values };';

    const open = async (storage, hash = '') => {
      const w = new JSDOM(markup, { pretendToBeVisual: true, url: base + hash }).window;
      w.ResizeObserver = class { observe() {} };
      w.HTMLCanvasElement.prototype.getContext = () => null;
      if (storage !== undefined) w.localStorage.setItem('tiny-hook-settings', storage);
      const errors = [];
      w.addEventListener('error', e => errors.push(e.message));
      const api = await new Function('__m', 'window', 'document', 'location', 'URL', 'Blob', 'ResizeObserver', 'localStorage',
        'return (async () => {' + script + '})();')(modules, w, w.document, w.location, URL, w.Blob, w.ResizeObserver, w.localStorage);
      const d = w.document;
      await until(() => !d.getElementById('download').disabled);
      return { w, d, api, errors };
    };
    const sizeOf = data => {
      const g = new THREE.BufferGeometry();
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength), n = view.getUint32(80, true);
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) for (let a = 0; a < 3; a++) {
        const x = view.getFloat32(84 + i * 50 + 12 + v * 12 + a * 4, true);
        lo[a] = Math.min(lo[a], x); hi[a] = Math.max(hi[a], x);
      }
      g.dispose();
      return hi.map((x, a) => +(x - lo[a]).toFixed(2));
    };

    const { w, d, api, errors } = await open();
    const p = model.parameters[0], key = p.key, label = 'Hook diameter';
    const slider = d.getElementById('p0'), box = d.getElementById('n0');

    // --- a slider for each setting, with the model's own ranges and defaults; the diameter first ---
    assert.deepEqual(model.parameters.map(q => q.label), [label, 'Hook length', 'Plate length', 'Plate width', 'Plate thickness']);
    assert.equal(d.querySelectorAll('#params input[type=range]').length, 5);
    assert.deepEqual(model.parameters.map(q => q.default), [5, 10, 20, 10, 2], 'the standard hook to start with');
    assert.equal(+slider.min, p.minimum); assert.equal(+slider.max, p.maximum);
    assert.equal(+slider.value, 5, 'a 5 mm peg to start with');
    assert.equal(box.value, '5', 'number box');
    assert.ok(d.getElementById('loading').classList.contains('done'), 'the loading screen goes away');

    // --- the header reads Printerators / Tiny Hooks, whose menu links the other generators ---
    assert.equal(d.querySelector('#apps a.home')?.href, 'https://printerators.github.io/');
    assert.equal(d.querySelector('#apps summary')?.textContent, 'Tiny Hooks');
    assert.equal(d.querySelector('#apps a[aria-current="page"]')?.href, 'https://printerators.github.io/tiny-hooks/', 'the menu marks this app');
    assert.ok([...d.querySelectorAll('#apps details.apps a')].some(a => a.href === 'https://printerators.github.io/desk-hooks/'), 'and links the others');

    // --- the default hook is built for the preview: 20 x 10 x 11.2 mm (worked out in TinyHookTests.swift) ---
    await until(() => requested.length > 0);
    assert.deepEqual(requested[0][1], Object.fromEntries(model.parameters.map(q => [q.key, q.default])), 'built with the defaults');
    assert.deepEqual(sizeOf((await session.export('hook', requested[0][1])).data).map(v => +v.toFixed(1)), [20, 10, 11.2]);

    // --- moving a slider rebuilds with that value, by the model's key ---
    requested.length = 0;
    slider.value = '8'; slider.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(box.value, '8', 'the number box follows the slider');
    await until(() => requested.length > 0);
    assert.equal(requested.at(-1)[1][key], 8);
    const i = model.parameters.findIndex(q => q.label === 'Plate length'), lengthKey = model.parameters[i].key;
    requested.length = 0;
    const lengthSlider = d.getElementById('p' + i);
    lengthSlider.value = '30'; lengthSlider.dispatchEvent(new w.Event('input', { bubbles: true }));
    await until(() => requested.length > 0);
    assert.equal(requested.at(-1)[1][lengthKey], 30);
    assert.deepEqual(sizeOf((await session.export('hook', requested.at(-1)[1])).data).slice(0, 2), [30, 10], 'an 8 mm peg on a 30 x 10 plate');

    // --- the plate is never smaller than the peg plus 1 mm each side: a thicker peg makes it bigger, and it can't be
    //     made smaller than the peg; the sliders show what is built ---
    const iw = model.parameters.findIndex(q => q.label === 'Plate width'), widthKey = model.parameters[iw].key;
    requested.length = 0;
    slider.value = '12'; slider.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(api.values()['Plate width'], 14, 'a 12 mm peg makes the 10 mm plate 14 wide');
    assert.equal(d.getElementById('n' + iw).value, '14', 'and its slider says so');
    assert.equal(api.values()['Plate length'], 30, 'the 30 mm length is long enough already');
    await until(() => requested.length > 0);
    assert.equal(requested.at(-1)[1][widthKey], 14, 'built with the wider plate');
    const widthSlider = d.getElementById('p' + iw);
    widthSlider.value = '4'; widthSlider.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(api.values()['Plate width'], 14, 'the plate can\'t be made narrower than the peg');
    assert.equal(widthSlider.value, '14');
    slider.value = '9.5'; slider.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(api.values()['Plate width'], 14, 'a thinner peg leaves the plate as it is');
    widthSlider.value = '4'; widthSlider.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal(api.values()['Plate width'], 12, 'and lets it be made narrower, to 9.5 + 2 rounded up to a whole millimetre');

    // --- typing a value out of range is held to the range and to the step ---
    box.value = '99'; box.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(api.values()[label], p.maximum, 'held to the maximum');
    box.value = '6.3'; box.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(api.values()[label], 6.5, 'and snapped to the step of 0.5');

    // --- the download is the STL of what the slider says ---
    let saved = null, name = '';
    const createObjectURL = URL.createObjectURL;
    URL.createObjectURL = blob => { saved = blob; return 'blob:test'; };
    w.HTMLAnchorElement.prototype.click = function () { name = this.download; };
    await d.getElementById('download').onclick();
    URL.createObjectURL = createObjectURL;
    assert.equal(name, 'tiny-hook.stl');
    // a 6.5 mm peg, 1 + 10 cos 15° + 2.85 sin 15° = 11.4 tall (see TinyHookTests.swift), on the plate the 12 mm peg
    // typed above made 14 wide: making the peg thinner again leaves the plate as it is
    assert.deepEqual(sizeOf(new Uint8Array(await saved.arrayBuffer())).map(v => +v.toFixed(1)), [30, 14, 11.4]);

    // --- the setting is kept, and bad saved values are not trusted ---
    await sleep(400);
    const kept = JSON.parse(w.localStorage.getItem('tiny-hook-settings'));
    assert.equal(kept[label], 6.5, 'saved by label');
    const again = await open(JSON.stringify(kept));
    assert.equal(again.d.getElementById('n0').value, '6.5', 'a reloaded page shows the saved diameter');
    const hostile = await open(JSON.stringify({ [label]: 'big' }));
    assert.equal(hostile.api.values()[label], p.default, 'a saved value that is not a number falls back to the default');
    const broken = await open('{not json');
    assert.equal(broken.api.values()[label], p.default, 'unreadable storage is ignored');

    // --- Share copies a link with the diameter; the link opens it, and saves nothing until something changes ---
    let copied = '';
    w.prompt = (message, text) => { copied = text; };
    await d.getElementById('share').onclick();
    const shared = new URL(copied);
    assert.equal(shared.origin + shared.pathname, base, 'a link to this page');
    assert.equal(new URLSearchParams(shared.hash.slice(1)).get(key), '6.5', 'with the diameter by the model\'s key');
    const linked = await open(JSON.stringify({ [label]: 3 }), `#${key}=9`);
    assert.equal(linked.api.values()[label], 9, 'the link wins over the saved setting');
    await sleep(400);
    assert.equal(JSON.parse(linked.w.localStorage.getItem('tiny-hook-settings'))[label], 3, 'the visitor\'s own setting is kept');
    const linkedBox = linked.d.getElementById('n0');
    linkedBox.value = '4'; linkedBox.dispatchEvent(new linked.w.Event('change', { bubbles: true }));
    assert.equal(linked.w.location.hash, '', 'a change takes the link out of the address bar');
    await sleep(400);
    assert.equal(JSON.parse(linked.w.localStorage.getItem('tiny-hook-settings'))[label], 4, 'and from then on it is saved');
    const odd = await open(undefined, `#${key}=far`);
    assert.equal(odd.api.values()[label], p.default, 'a link value that is not a number is the default');
    const tight = await open(undefined, `#${key}=12&${widthKey}=4&${lengthKey}=8`);
    assert.deepEqual([tight.api.values()['Plate length'], tight.api.values()['Plate width']], [14, 14], 'a link with a plate too small for its peg opens with the smallest plate that fits');
    const stored = await open(JSON.stringify({ [label]: 12, 'Plate width': 4 }));
    assert.equal(stored.api.values()['Plate width'], 14, 'and so do saved settings');

    // --- reset ---
    d.getElementById('reset').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.deepEqual(api.values(), Object.fromEntries(model.parameters.map(q => [q.label, q.default])), 'reset puts every setting back');

    // --- no WebGL here, so the preview says so, and the page threw nothing ---
    await sleep(300);
    assert.match(d.getElementById('pvMsg').textContent, /WebGL/);
    assert.deepEqual([...errors, ...again.errors, ...hostile.errors, ...broken.errors, ...linked.errors, ...odd.errors, ...tight.errors, ...stored.errors], []);
  } finally {
    server.close();
  }
});
