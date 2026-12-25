// Records sent from the test copy of the app to the company's (src/product-transfer.js, worker/envios.js; 24-12-2026):
// what differs, what is replaced and what the company keeps. And from a .zip to the test copy (25-12-2026). Made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fingerprint, fingerprintText, differingParts, isEmptyRecord, editedInApp, recordToSend, receiveRecord, recordsIn, loadRecord, changedParts } from '../src/product-transfer.js';
import { workingRecord } from '../src/working-record.js';
import { atenderEnvio } from '../worker/envios.js';
import { KvEnMemoria } from '../worker/pedidos.js';

const demo = (id) => JSON.parse(readFileSync(new URL(`../demo/products/${id}.json`, import.meta.url), 'utf8'));
const differs = async (a, b) => differingParts(await fingerprint(a), await fingerprint(b));

test('fingerprint: only the data count, not how they are written nor what each copy decides', async () => {
  const p = demo('mani-tostado');
  const sameData = { ...Object.fromEntries(Object.entries(structuredClone(p)).reverse()), ring_color: '#123456', notes: 'otra nota', highlight: p.highlight,
    presentations: [{ net_weight_g: 25, container: 'other', barcode: null, barcode_source: null }], label_parts: { follow_us: false },
    confirmed_alerts: [{ alert: 'missing_origin', decision: 'accepted', date: '2026-12-01' }], last_print: { net_weight_g: 25, variant: {} },
    field_states: { ingredients: 'confirmed' } };
  sameData.composition = { ...sameData.composition, usage_instructions: null, extra_text: undefined };
  assert.deepEqual(await differs(p, sameData), []);

  const change = (f) => { const q = structuredClone(p); f(q); return q; };
  assert.deepEqual(await differs(p, change((q) => { q.product_name = 'Maní'; })), ['name']);
  assert.deepEqual(await differs(p, change((q) => { delete q.highlight; })), ['texts']);
  assert.deepEqual(await differs(change((q) => { delete q.highlight; }), change((q) => { q.highlight = []; })), []);
  assert.deepEqual(await differs(p, change((q) => { q.composition.country_of_origin = 'Perú'; })), ['composition']);
  // «Sin alérgenos» is a datum; not knowing them is another thing
  assert.deepEqual(await differs(change((q) => { q.composition.may_contain = []; }), change((q) => { q.composition.may_contain = null; })), ['composition']);
  assert.deepEqual(await differs(p, change((q) => { q.nutrition.per_100g.sodium_mg.value += 1; })), ['nutrition']);
  assert.deepEqual(await differs(p, change((q) => { q.field_states = { ingredients: 'doubtful' }; })), ['other']);
  const mix = demo('mezcla-demo'), other = structuredClone(mix);
  other.recipe.components[0].g_per_100g += 1;
  assert.deepEqual(await differs(mix, other), ['recipe']);
});

test('a record without data: also when the app put the ingredients of a known herb', async () => {
  const herb = { format_version: 1, id: 'manzanilla', type: 'simple', status: 'pending', product_name: 'Manzanilla', description: ['MANZANILLA'], presentations: [] };
  const saved = workingRecord(herb);   // what the app saves when only its color changes
  assert.equal(saved.status, 'active');
  assert.deepEqual([isEmptyRecord(herb), isEmptyRecord(saved), isEmptyRecord({ ...saved, field_states: { ingredients: 'confirmed' } })], [true, true, false]);
  assert.deepEqual([editedInApp(demo('mani-tostado')), editedInApp({ reading: { id: 'x' } }), editedInApp({ sources: [{ id: 'app' }] })], [false, true, true]);
});

test('receiving: the data change; weights, barcodes, ring color, label parts, decisions and last print stay', () => {
  const sent = recordToSend({ ...demo('mani-tostado'), last_print: { net_weight_g: 100, variant: {} }, reading: { id: 'r1', date: '2026-12-01' } });
  assert.deepEqual([sent.last_print, sent.reading], [undefined, undefined]);
  const own = { presentations: [{ net_weight_g: 250, container: 'kraft_pouch', barcode: '2000000000060', barcode_source: 'own' }], ring_color: '#3B6EA5',
    label_parts: { highlight: true, follow_us: false }, confirmed_alerts: [{ alert: 'missing_origin', decision: 'accepted', date: '2026-12-01' }],
    last_print: { net_weight_g: 250, variant: {} } };
  const mine = { format_version: 1, id: 'mani-tostado', type: 'simple', status: 'pending', product_name: 'Maní', description: ['MANÍ'], ...own };
  const next = receiveRecord(mine, sent, { products: [mine] });
  assert.deepEqual(next, { ...sent, ...own });

  // Without a decision there, the one sent is used
  const bare = receiveRecord({ ...mine, label_parts: undefined, ring_color: null }, { ...sent, label_parts: { follow_us: false } }, { products: [mine] });
  assert.deepEqual([bare.label_parts, bare.ring_color], [{ follow_us: false }, sent.ring_color]);
});

test('receiving a new product: it does not repeat a barcode or a ring color of another one', () => {
  const sent = demo('mani-tostado');
  const other = { ...demo('pistachos-salados'), ring_color: sent.ring_color.toLowerCase(), presentations: sent.presentations };
  const next = receiveRecord(null, sent, { products: [other], freeColor: '#9CCC65' });
  assert.deepEqual([next.ring_color, next.presentations], ['#9CCC65', [{ ...sent.presentations[0], barcode: null, barcode_source: null }]]);
  assert.deepEqual(receiveRecord(null, sent, { products: [demo('pistachos-salados')], freeColor: '#9CCC65' }), sent);
});

test('records in a .zip: its products folder or, without one, every .json; what cannot be used is told apart', () => {
  const file = (name, x) => ({ name, bytes: new TextEncoder().encode(typeof x === 'string' ? x : JSON.stringify(x)) });
  const [peanut, raisins] = [demo('mani-tostado'), demo('pasas-con-aceite')];
  const folder = recordsIn([file('Data/company.json', { brand: 'x' }), file('Data/products/a.json', peanut), file('Data/products/old/b.json', raisins), file('Data/etiquetas/x.pdf', 'x')]);
  assert.deepEqual(folder, { records: [peanut], bad: [], others: 3 });
  const loose = recordsIn([file('x.json', `\uFEFF${JSON.stringify(peanut)}`), file('y.JSON', raisins), file('z.json', peanut), file('company.json', { brand: 'x' }), file('w.json', '{'), file('leeme.txt', 'x')]);
  assert.deepEqual(loose.records.map((p) => p.id), ['mani-tostado', 'pasas-con-aceite']);
  assert.deepEqual([loose.bad, loose.others], [[{ name: 'z.json', why: 'repeated' }, { name: 'company.json', why: 'record' }, { name: 'w.json', why: 'json' }], 1]);

  const wrong = [null, [], 5, { ...peanut, id: '../company' }, { ...peanut, id: 'Mani' }, { ...peanut, product_name: ' ' }, { ...peanut, type: 'x' }, { ...peanut, status: undefined },
    { ...peanut, presentations: [] }, { ...peanut, presentations: [{ net_weight_g: 'x' }] }];
  for (const p of wrong) assert.deepEqual(recordsIn([file('p.json', p)]).bad, [{ name: 'p.json', why: 'record' }], JSON.stringify(p)?.slice(0, 60));
});

test('loading from a file: the file wins, also in weights and color; what it does not say stays', () => {
  const file = demo('mani-tostado');
  const mine = { ...structuredClone(file), ring_color: '#3B6EA5', presentations: [{ net_weight_g: 250, container: 'kraft_pouch', barcode: null, barcode_source: null }],
    label_parts: { follow_us: false }, last_print: { net_weight_g: 250, variant: {} }, reading: { id: 'r1', date: '2026-12-01' } };
  const next = loadRecord(mine, file);
  assert.deepEqual(next, { ...file, label_parts: mine.label_parts, last_print: mine.last_print });
  assert.deepEqual(changedParts(mine, next), ['weights', 'color']);
  assert.deepEqual(loadRecord(null, file), file);
  // Loaded, it is no longer different; nor by how it is written, how it was read or its last print
  assert.deepEqual(changedParts(next, loadRecord(next, file)), []);
  assert.deepEqual(changedParts({ ...file, ring_color: file.ring_color.toLowerCase(), reading: { id: 'r1' }, last_print: { net_weight_g: 1 }, field_states: { ingredients: 'confirmed' } }, file), []);

  const change = (x) => changedParts(file, loadRecord(file, { ...structuredClone(file), ...x }));
  assert.deepEqual(change({ product_name: 'Maní' }), ['name']);
  assert.deepEqual(change({ highlight: [] }), ['texts']);
  assert.deepEqual(change({ label_parts: { highlight: false } }), ['label']);
  assert.deepEqual(change({ nutrition_exempt: 'spice' }), ['nutrition']);
  // A field this version does not know yet is not lost in silence
  assert.deepEqual(change({ new_field: { a: 1 } }), ['other']);
  // The ingredients the app put from the name of a herb are not a difference
  const herb = { format_version: 1, id: 'manzanilla', type: 'simple', status: 'pending', product_name: 'Manzanilla', description: ['MANZANILLA'], presentations: file.presentations };
  assert.deepEqual(changedParts(workingRecord(herb), loadRecord(workingRecord(herb), herb)), []);
});

test('server: a file waits until it is picked up; only records and logos; the summary says who published it', async () => {
  const kv = new KvEnMemoria();
  const bytes = (x) => new TextEncoder().encode(x).buffer;
  const call = (accion, { consulta = {}, cuerpo = {}, crudo } = {}) =>
    atenderEnvio(kv, accion, { consulta: new URLSearchParams(consulta), cuerpo: crudo ?? bytes(JSON.stringify(cuerpo)), abierta: 'Persona Ficticia' });
  assert.deepEqual(await call('estado'), { disponible: true, envios: [], resumen: null });
  const base = fingerprintText(await fingerprint(demo('mani-tostado')));
  await call('enviar', { consulta: { ruta: 'products/mani-tostado.json', nombre: 'Maní tostado', base }, crudo: bytes('{"id":"mani-tostado"}') });
  await call('enviar', { consulta: { ruta: 'marca/descargas/logo grande.PNG', nombre: 'logo grande.PNG' }, crudo: bytes('imagen') });
  const { envios } = await call('estado');
  assert.deepEqual(envios.map((e) => [e.ruta, e.nombre, e.base]), [['products/mani-tostado.json', 'Maní tostado', base], ['marca/descargas/logo grande.PNG', 'logo grande.PNG', undefined]]);
  // The metadata of a key must fit in 1024 bytes
  assert.ok(new TextEncoder().encode(JSON.stringify([...kv.m.values()][0].metadata)).length < 1024);
  const uno = await call('bajar', { cuerpo: { ruta: 'products/mani-tostado.json' } });
  assert.deepEqual([new TextDecoder().decode(uno.contenido), uno.tipo], ['{"id":"mani-tostado"}', 'application/json']);
  assert.equal((await call('bajar', { cuerpo: { ruta: 'marca/descargas/logo grande.PNG' } })).tipo, 'image/png');
  await call('quitar', { cuerpo: { rutas: envios.map((e) => e.ruta) } });
  assert.equal(await call('bajar', { cuerpo: { ruta: 'products/mani-tostado.json' } }), null);

  for (const ruta of ['company.json', 'app.json', 'products/../company.json', 'marca/logo.png', 'marca/descargas/a/b.png', 'marca/descargas/x.html', '']) {
    await assert.rejects(call('enviar', { consulta: { ruta }, crudo: bytes('x') }), /no se puede mandar/, ruta);
  }
  await assert.rejects(call('enviar', { consulta: { ruta: 'products/x.json' }, crudo: new ArrayBuffer(0) }), /vacío/);
  await assert.rejects(call('enviar', { consulta: { ruta: 'products/x.json' }, crudo: new ArrayBuffer(25 * 1024 * 1024 + 1) }), /25 MB/);

  await call('resumen', { cuerpo: { productos: { chia: { nombre: 'Chía' } }, logos: {} } });
  const { resumen } = await call('estado');
  assert.deepEqual([resumen.abierta, resumen.productos.chia.nombre, Number.isNaN(Date.parse(resumen.fecha))], ['Persona Ficticia', 'Chía', false]);
  assert.equal(await call('otra'), null);
  assert.equal((await atenderEnvio(null, 'estado', { consulta: new URLSearchParams(), cuerpo: bytes('{}') })).disponible, false);
});
