// Scientific names in INGREDIENTES print in italics (23-12-2026, decisiones-3 (71) C); nothing else changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scientificParts, isNameWithSpecies } from '../src/scientific.js';
import { segments, componentAsIngredient } from '../src/ingredients.js';
import { PLANTS } from '../src/reference/plants.js';
import { loadFolder, DEMO_FOLDER } from '../src/node/load-folder.js';
import { buildLabelData } from '../src/label-data.js';
import { labelMarkup } from '../src/template/label.js';
import { LABEL_FONTS } from '../src/render/label-pdf.js';

const italics = (t) => scientificParts(t).map((x) => x.text);

test('scientific names: every one of the plants (and its other Latin names) is recognized', () => {
  for (const p of PLANTS) {
    const [genus, second] = p.scientific.split(' ');
    const expected = second === 'sp.' ? [genus] : second === 'x' ? p.scientific.split(' x ') : [p.scientific];
    assert.deepEqual(italics(`${p.name} (${p.scientific})`), expected, p.name);
  }
  for (const n of ['Matricaria chamomilla', 'Aloysia triphylla', 'Lippia citriodora', 'Salvia rosmarinus', 'Mentha piperita']) assert.deepEqual(italics(n), [n]);
});

test('scientific names: «sp.», the «x» of a hybrid and the author go upright; capitals are put right', () => {
  assert.deepEqual(scientificParts('cola de caballo (Equisetum sp.)'), [{ start: 17, end: 26, text: 'Equisetum' }]);
  assert.deepEqual(italics('menta (Mentha x piperita L.), boldo (Peumus boldus Mol.)'), ['Mentha', 'piperita', 'Peumus boldus']);
  assert.deepEqual(italics('Mentha ×piperita'), ['Mentha', 'piperita']);
  // The ingredients read from a bag are stored in lowercase
  assert.deepEqual(italics('flor de jamaica (hibiscus sabdariffa l.), rosa spp.'), ['Hibiscus sabdariffa', 'Rosa']);
  assert.deepEqual(italics('SALVIA HISPANICA'), ['Salvia hispanica']);
});

test('scientific names: Spanish words that look like one, or a genus alone, stay as they are', () => {
  for (const t of ['Rosa mosqueta', 'harina (Harina integral)', 'Avena integral', 'Macadamia tostada', 'salvia seca', 'Hibiscus', 'moringa en polvo',
    'Stevia', 'aceite de oliva extra virgen', 'Vitamina C', 'canela (Canela molida)', '']) assert.deepEqual(italics(t), [], t);
});

test('segments: italics only where there is a scientific name; an allergen inside it keeps its bold', () => {
  assert.deepEqual(segments('{maní}, sal'), [{ text: 'maní', bold: true }, { text: ', sal', bold: false }]);
  assert.deepEqual(segments('té (Camellia sinensis), menta'),
    [{ text: 'té (', bold: false }, { text: 'Camellia sinensis', bold: false, italic: true }, { text: '), menta', bold: false }]);
  assert.deepEqual(segments('{avellana} europea (corylus {avellana})'), [{ text: 'avellana', bold: true }, { text: ' europea (', bold: false },
    { text: 'Corylus ', bold: false, italic: true }, { text: 'avellana', bold: true, italic: true }, { text: ')', bold: false }]);
});

test('mix: a plant with its species goes as it is, without repeating its name', () => {
  assert.equal(componentAsIngredient('manzanilla', 'manzanilla (Matricaria recutita)'), 'manzanilla (Matricaria recutita)');
  assert.equal(componentAsIngredient('menta', 'hojas de menta secas (Mentha sp.)'), 'hojas de menta secas (Mentha sp.)');
  assert.equal(componentAsIngredient('avellana chilena', '{avellana} chilena (Gevuina {avellana})'), '{avellana} chilena (Gevuina {avellana})');
  assert.equal(componentAsIngredient('chocolate', 'cobertura (azúcar, cacao)'), 'chocolate (cobertura (azúcar, cacao))');
  assert.equal(isNameWithSpecies('manzanilla (Matricaria recutita, azúcar)'), false);
});

test('label: <i> in the ingredients, only with a scientific name, and the data of the rest does not change', () => {
  const store = loadFolder(DEMO_FOLDER);
  for (const id of store.products.keys()) {
    if (store.products.get(id).type === 'management_only') continue;
    const d = buildLabelData(store, { productId: id });
    assert.ok(d.ingredients.segments.every((s) => !('italic' in s)), id);
    assert.ok(!labelMarkup(d, store.company).html.includes('<i>'), id);
  }
  store.products.set('hierba', { format_version: 1, id: 'hierba', type: 'simple', status: 'pending', product_name: 'Menta piperita', description: ['MENTA PIPERITA'],
    presentations: [{ net_weight_g: 50, container: 'small_pouch', barcode: null, barcode_source: null }] });
  const { html } = labelMarkup(buildLabelData(store, { productId: 'hierba' }), store.company);
  assert.ok(html.includes('<b>INGREDIENTES:</b> menta piperita (<i>Mentha</i> x <i>piperita</i>).'));
});

test('the italic letters are among the label fonts, in the app, its cache, the server and Node', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.ok(LABEL_FONTS.some((f) => f.startsWith('italic 400')));
  assert.match(read('app/estilos.css'), /@font-face\{font-family:"Roboto Condensed";src:url\(fonts\/roboto-condensed-italic\.woff2\)[^}]*font-style:italic\}/);
  for (const f of ['app/sw.js', 'worker/index.js', 'src/node/app-fonts.js']) assert.match(read(f), /roboto-condensed-italic\.woff2/, f);
  for (const f of ['src/template/layout.js', 'src/sheet/page.js']) assert.match(read(f), /"italic 400 6\.2px 'Roboto Condensed'"/, f);
});
