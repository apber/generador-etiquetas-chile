// Hierbas, infusiones y especias reconocidas por su nombre (23-12-2026), y la ficha de trabajo de un producto sin datos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANTS, findPlant } from '../src/reference/plants.js';
import { normalName } from '../src/reference/library.js';
import { workingRecord, keepTyped, isPlantRecord } from '../src/working-record.js';
import { notOnlyPlants } from '../src/claims.js';
import { allergensInIngredients } from '../src/reading/text.js';
import { prepararEtiqueta } from '../worker/etiqueta.js';

const catalog = JSON.parse(readFileSync(new URL('../data/allergens.json', import.meta.url), 'utf8'));
const { foods } = JSON.parse(readFileSync(new URL('../data/reference-foods.json', import.meta.url), 'utf8'));
const ing = (n) => findPlant(n)?.ingredients ?? null;

test('plants: each name once, not a food of the library, with a species and without allergens or other ingredients', () => {
  const seen = new Set(foods.flatMap((f) => [f.name, ...f.also]).map(normalName));
  for (const p of PLANTS) {
    assert.match(p.scientific, /^[A-Z][a-z]+ (sp\.|x [a-z]+|[a-z]+)$/, p.name);
    for (const n of [p.name, ...p.also]) { assert.ok(!seen.has(normalName(n)), n); seen.add(normalName(n)); }
    assert.deepEqual(notOnlyPlants(`${p.name} (${p.scientific})`), [], p.name);
    assert.deepEqual(allergensInIngredients(`${p.name} (${p.scientific})`, catalog), [], p.name);
  }
});

test('plants: by its common or scientific name, with its part and form; the use is left out', () => {
  assert.equal(ing('Flor de Jamaica'), 'flor de Jamaica (Hibiscus sabdariffa)');
  assert.equal(ing('HIBISCUS SABDARIFFA'), 'flor de Jamaica (Hibiscus sabdariffa)');
  assert.equal(ing('Cola de caballo'), 'cola de caballo (Equisetum sp.)');
  assert.equal(ing('Anís estrellado'), 'anís estrellado (Illicium verum)');
  assert.equal(ing('Té de manzanilla'), 'manzanilla (Matricaria recutita)');
  assert.equal(ing('Hojas de menta secas'), 'hojas de menta secas (Mentha sp.)');
  assert.equal(ing('Canela en rama'), 'canela en rama (Cinnamomum sp.)');
  assert.equal(findPlant('Canela molida').kind, 'spice');
});

test('plants: a blend or another form of the food is not the plant', () => {
  for (const n of ['Té verde del cerro', 'Té tardes con menta', 'Té rojo frutos del valle', 'Té frutilla rosa', 'Té verde con jengibre',
    'Jengibre confitado', 'Nuez de Brasil', 'Mix de hierbas', 'Aceite de orégano', 'Mermelada de rosa mosqueta', '']) assert.equal(ing(n), null, n);
});

const pend = (product_name, x = {}) => ({ format_version: 1, id: 'x', type: 'simple', status: 'pending', product_name, presentations: [], ...x });

test('working record: blanks to fill in, or the plant to confirm; records with data are the same object', () => {
  const v = workingRecord(pend('Producto de fantasía'));
  assert.equal(v.status, 'pending');
  assert.deepEqual([v.composition.ingredients, v.composition.contains, v.nutrition.serving], [null, null, null]);
  const j = workingRecord(pend('Flor de Jamaica'));
  assert.deepEqual([j.status, j.nutrition_exempt, j.field_states.ingredients, isPlantRecord(j)], ['active', 'stimulant', 'unconfirmed', true]);
  assert.deepEqual(j.composition.contains, []);
  assert.equal(workingRecord(j), j);
  assert.equal(workingRecord(pend('Flor de Jamaica', { nutrition_exempt: 'spice' })).nutrition_exempt, 'spice');
});

test('reading the bag: what was typed and the bag does not say is kept; what the bag says wins', () => {
  const before = workingRecord(pend('Flor de Jamaica'));
  before.composition.usage_instructions = '1 cucharada en 1 taza';
  before.composition.country_of_origin = 'México';
  before.composition.field_sources = { usage_instructions: 'app', country_of_origin: 'app' };
  before.sources.push({ id: 'app', level: 1 });
  const next = { composition: { ingredients: null, contains: null, may_contain: null, country_of_origin: 'Perú', usage_instructions: null, storage: null, source: 'f1' }, sources: [{ id: 'f1', level: 1 }], field_states: {} };
  keepTyped(next, before);
  assert.equal(next.composition.usage_instructions, '1 cucharada en 1 taza');
  assert.equal(next.composition.country_of_origin, 'Perú');
  assert.equal(next.composition.ingredients, 'flor de Jamaica (Hibiscus sabdariffa)');
  assert.equal(next.field_states.ingredients, 'unconfirmed');
  assert.equal(next.composition.contains, null);   // the allergens of the bag are never assumed
  assert.deepEqual(next.sources.map((s) => s.id), ['f1', 'planta', 'app']);
  // Data from the internet is not «typed»: it is not mixed with the supplier's
  const internet = { composition: { ingredients: 'papaya, azúcar', source: 'ref-ing' }, sources: [] };
  assert.equal(keepTyped({ composition: { ingredients: null }, sources: [] }, internet).composition.ingredients, null);
});

test('server: a label without table is accepted (an infusion, or a product without data)', () => {
  const labelData = { front: {}, nutrition: null, packer: {} };
  assert.equal(prepararEtiqueta({ labelData, company: {} }).labelData, labelData);
  assert.throws(() => prepararEtiqueta({ labelData: { nutrition: null }, company: {} }), /Faltan/);
});
