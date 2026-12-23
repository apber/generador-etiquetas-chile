// Datos de internet (16-12-2026): biblioteca, búsqueda con consenso, ficha llenada, filas que faltan y la tabla de
// referencia elegida en la receta de una mezcla. Sin red: las respuestas de USDA y Open Food Facts son inventadas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadFolder, DEMO_FOLDER } from '../src/node/load-folder.js';
import { findFood } from '../src/reference/library.js';
import { translate, searchReference, consensus, pickUsda } from '../src/reference/search.js';
import { fillRecord, fillMissing, keepReferenceTable, withReferenceTable, hasReferenceTable, usualMayContain, referenceTable } from '../src/reference/record.js';
import { checkValues } from '../src/nutrients.js';
import { buildLabelData } from '../src/label-data.js';
import { appLabelData, withRecipe } from '../src/app-label.js';

const { foods } = JSON.parse(readFileSync(new URL('../data/reference-foods.json', import.meta.url), 'utf8'));
const store = loadFolder(DEMO_FOLDER);
const ids = new Set(store.catalog.allergens.map((a) => a.id));
const date = '2026-12-16';

test('library: every food is consistent, has known allergens and a unique name', () => {
  const names = new Set();
  for (const f of foods) {
    assert.deepEqual(checkValues(f.per_100g).filter((c) => c.check !== 'fat_parts_low'), [], f.name);
    for (const c of f.contains) assert.ok(ids.has(c), `${f.name}: ${c}`);
    assert.equal(f.contains.length > 0, f.ingredients.includes('{'), `${f.name}: allergen marked`);
    for (const n of [f.name, ...f.also]) { assert.ok(!names.has(n), n); names.add(n); }
  }
});

test('library: only the whole name counts; the company list goes first', () => {
  assert.equal(findFood('CHÍA', foods).name, 'chía');
  assert.equal(findFood('Nuez mariposa', foods).name, 'nueces');
  assert.equal(findFood('Almendras con chocolate', foods), null);
  assert.equal(findFood('Avellana chilena', foods), null);
  const propia = [{ name: 'chía', source: { from: 'propia', note: '' }, per_100g: {} }];
  assert.equal(findFood('Chía', propia, foods).source.from, 'propia');
});

test('translate: one known food; a mix or an unknown word is not searched', () => {
  assert.deepEqual(translate('Avellanas tostadas').terms, ['hazelnuts', 'roasted']);
  assert.equal(translate('Maní con sal').salt, true);
  for (const n of ['Anís estrellado', 'Pasas y maní', 'Nueces con chocolate', 'Avellana chilena', '']) assert.equal(translate(n), null, n);
});

const nut = (o) => Object.entries(o).map(([nutrientNumber, value]) => ({ nutrientNumber, value }));
const HAZEL = { 203: 15, 204: 62.4, 205: 17.6, 291: 9.4, 269: 4.9, 307: 0, 606: 4.5, 645: 46.6, 646: 8.5 };
const usda = [
  { fdcId: 1, description: 'Nuts, hazelnuts or filberts', foodNutrients: nut({ ...HAZEL, 203: 14 }) },
  { fdcId: 2, description: 'Nuts, hazelnuts or filberts, dry roasted, without salt added', foodNutrients: nut(HAZEL) },
  { fdcId: 3, description: 'Nuts, hazelnuts, oil roasted, with salt added', foodNutrients: nut(HAZEL) },
];
const off = (name, p, f, c, extra = {}) => ({ product_name: name, ingredients_n: 1, nutriments: { proteins_100g: p, fat_100g: f, carbohydrates_100g: c }, ...extra });
const red = (products, status = 200) => async (url, init) => {
  if (String(url).includes('nal.usda')) { assert.equal(init.headers['X-Api-Key'], 'k'); assert.ok(!String(url).includes('k=')); return new Response(JSON.stringify({ foods: usda })); }
  return new Response(JSON.stringify({ products }), { status });
};

test('search: same shape in USDA and at least one other independent table', async () => {
  assert.equal(pickUsda(usda, translate('Avellanas tostadas')).food.fdcId, 2);
  assert.equal(pickUsda(usda, translate('Avellanas')).food.fdcId, 1);
  const r = await searchReference('Avellanas tostadas', { apiKey: 'k', fetchImpl: red([off('Avellanas tostadas', 14, 61, 8), off('Crema de avellanas con chocolate', 5, 30, 55)]) });
  assert.equal(r.status, 'found');
  assert.deepEqual(r.food.contains, ['hazelnut']);
  assert.equal(r.food.per_100g.available_carbohydrates_g, 8.2);
  assert.match(r.food.source.note, /1 de 1/);
});

test('search: a copy of USDA is not a second source; without agreement nothing is filled', async () => {
  const u = pickUsda(usda, translate('Avellanas tostadas')).values;
  assert.deepEqual(consensus(u, [off('a', 15, 62.4, 17.6), off('b', 15, 62.4, 8.2)]), { agree: 0, compared: 0 });
  assert.deepEqual(consensus(u, [off('a', 14, 61, 8), off('b', 14, 61, 8)]), { agree: 1, compared: 1 });
  const go = (p, s) => searchReference('Avellanas tostadas', { apiKey: 'k', fetchImpl: red(p, s) }).then((r) => r.status);
  assert.equal(await go([off('Avellanas tostadas', 8, 40, 30)]), 'no_consensus');
  assert.equal(await go([], 429), 'unavailable');
  assert.equal((await searchReference('Avellanas tostadas', { apiKey: '' })).status, 'no_key');
});

test('a record without data is filled and prints; origin and, without other records, "may contain" stay to complete', () => {
  const p = { format_version: 1, id: 'chia', type: 'simple', status: 'pending', product_name: 'Chía', presentations: [{ net_weight_g: 50, container: 'small_pouch' }] };
  const food = findFood('Chía', foods);
  const q = fillRecord(p, food, { date });
  assert.ok(hasReferenceTable(q));
  const d = buildLabelData({ ...store, products: new Map([['chia', q]]) }, { productId: 'chia' });
  assert.equal(d.incomplete, false);
  assert.deepEqual(d.front.seals, []);
  assert.ok(d.alerts.some((a) => a.code === 'missing_origin') && d.alerts.some((a) => a.code === 'missing_may_contain'));
  const usual = usualMayContain(store.products.values(), store.catalog);
  const r = fillRecord(p, findFood('Nueces', foods), { date, usual: ['gluten', 'tree_nuts', 'peanut'] });
  assert.deepEqual(r.composition.may_contain, ['gluten', 'tree_nuts', 'peanut']);
  assert.ok(usual === null || Array.isArray(usual));
});

test('missing rows are completed and the supplier data is kept', () => {
  const p = structuredClone(store.products.get('pasas-con-aceite'));
  delete p.nutrition.per_100g.total_sugars_g;
  const { record, filled } = fillMissing(p, findFood('Pasas', foods), { date });
  assert.ok(filled.includes('total_sugars_g') && !filled.includes('energy_kcal'));
  assert.equal(record.nutrition.per_100g.energy_kcal.value, p.nutrition.per_100g.energy_kcal.value);
  assert.equal(record.nutrition.per_100g.total_sugars_g.source, 'ref');
  assert.equal(hasReferenceTable(record), false);
});

test('recipe: the reference table of a component changes the table and never its ingredients or allergens', () => {
  const s = { ...store, products: new Map(store.products) };
  const pasas = { ...s.products.get('pasas-con-aceite'), nutrition_reference: referenceTable(findFood('Pasas', foods), date) };
  s.products.set(pasas.id, pasas);
  const mezcla = s.products.get('mezcla-demo');
  const receta = (table) => ({ components: mezcla.recipe.components.map((c) => (c.product === pasas.id && table ? { ...c, table } : c)) });
  const a = appLabelData(s, mezcla.id, { receta: receta(null) });
  const b = appLabelData(s, mezcla.id, { receta: receta('reference') });
  assert.notEqual(a.nutrition.per100gRaw.energy_kcal, b.nutrition.per100gRaw.energy_kcal);
  assert.deepEqual([a.ingredients.text, a.contains.text, a.mayContain.text, a.front.seals.length > 0], [b.ingredients.text, b.contains.text, b.mayContain.text, b.front.seals.length > 0]);
  assert.ok(b.alerts.some((x) => x.code === 'pasas-con-aceite/reference_data:ref'));
  assert.equal(withReferenceTable(mezcla), mezcla);
});

test('a one-time recipe gives a label to a mix without one and the record does not change', () => {
  const p = { format_version: 1, id: 'mix-x', type: 'mix', status: 'pending', product_name: 'Mix X', description: ['MEZCLA'], presentations: [{ net_weight_g: 50, container: 'small_pouch' }] };
  const s = { ...store, products: new Map([...store.products, [p.id, p]]) };
  assert.equal(appLabelData(s, p.id).nutrition, null);
  const receta = { components: [{ product: 'mani-tostado', g_per_100g: 50 }, { product: 'pasas-con-aceite', g_per_100g: 50 }] };
  const d = appLabelData(s, p.id, { receta, peso: 50 });
  assert.equal(d.incomplete, false);
  assert.equal(d.nutrition.serving.g, 30);
  assert.ok(d.ingredients && !d.seals.unknown);
  assert.equal(s.products.get(p.id).status, 'pending');
  assert.equal(withRecipe(p, receta).status, 'active');
});

test('supplier photos keep the reference table under other source names', () => {
  const p = fillRecord({ id: 'x', type: 'simple', status: 'pending', product_name: 'Higos', presentations: [] }, findFood('Higos', foods), { date });
  const k = keepReferenceTable(p);
  assert.equal(k.nutrition.per_100g.energy_kcal.source, 'ref-ref');
  assert.deepEqual(k.sources.map((s) => s.id), ['ref-ref']);
  assert.equal(keepReferenceTable(store.products.get('mani-tostado')), null);
});
