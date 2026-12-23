import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFolder, DEMO_FOLDER } from '../src/node/load-folder.js';
import { buildLabelData, REMOVE_SEAL } from '../src/label-data.js';

const demo = () => loadFolder(DEMO_FOLDER);
const build = (store, productId, extra = {}, options) => buildLabelData(store, { productId, ...extra }, options);
const row = (d, key) => d.nutrition.rows.find((r) => r.key === key);
const codes = (d) => d.alerts.map((a) => a.code);

/** Copy of the demo store with one record changed. */
function withProduct(store, id, change) {
  const products = new Map(store.products);
  products.set(id, change(structuredClone(store.products.get(id))));
  return { ...store, products };
}

test('simple product without additions: no seals, slogan without seals', () => {
  const d = build(demo(), 'mani-tostado');
  assert.deepEqual(d.front.seals, []);
  assert.equal(d.front.slogan, 'DEL HUERTO A TU MESA');
  assert.equal(d.nutrition.servingsPerPackage.text, 'aprox. 3');
  assert.equal(d.nutrition.serving.text, 'Porción: ¼ taza (30 g)');
  assert.equal(row(d, 'energy_kcal').perServing.text, '177');
  assert.equal(d.contains.text, 'maní');
  assert.equal(d.mayContain.text, 'frutos de cáscara, soya, sésamo');
  assert.equal(d.packer.title, 'ENVASADO POR:');
  assert.equal(d.packer.text, 'Empresa Demo SpA, Calle Ficticia 123, Ciudad Demo, Chile.');
  assert.deepEqual(d.origin, { title: 'ORIGEN:', text: 'Chile' });
  assert.equal(d.storage, 'Conservar en lugar fresco y seco.');
  assert.deepEqual(d.blocking, { review: [], ask: [] });
  assert.ok(codes(d).includes('over_limit_not_added:energy'));
});

test('added sugar and fat: three seals, slogan with seals, own storage text', () => {
  const d = build(demo(), 'almendras-chocolate');
  assert.deepEqual(d.front.seals, ['energy', 'sugars', 'saturated_fat']);
  assert.deepEqual(d.front.sealNames, ['ALTO EN CALORÍAS', 'ALTO EN AZÚCARES', 'ALTO EN GRASAS SATURADAS']);
  assert.equal(d.front.slogan, 'SABOR EN CADA BOCADO');
  assert.equal(d.contains.text, 'almendras, leche, soya');
  assert.equal(d.mayContain.text, 'maní, otros frutos de cáscara, gluten');
  assert.equal(d.storage, 'Conservar en lugar fresco y seco. Se recomienda refrigerar.');
  assert.ok(d.ingredients.segments.some((s) => s.bold && s.text === 'leche'));
});

test('in-shell product: note, sodium seal and servings on the edible part', () => {
  const store = demo();
  let d = build(store, 'pistachos-salados');
  assert.equal(d.nutrition.note, 'Valores por parte comestible (sin cáscara)');
  assert.deepEqual(d.front.seals, ['sodium']);
  assert.equal(d.nutrition.servingsPerPackage.basedOnG, 50); // 100 g with shell, 50 g edible
  assert.equal(d.nutrition.servingsPerPackage.text, 'aprox. 2');
  // Without the edible part: alert, servings on the weight with shell
  d = build(withProduct(store, 'pistachos-salados', (p) => { delete p.composition.edible_g_per_100g; return p; }), 'pistachos-salados');
  assert.ok(d.blocking.ask.includes('missing_edible_part'));
  assert.equal(d.nutrition.servingsPerPackage.text, 'aprox. 3');
});

test('mix: weighted table, seals from what any component adds, ingredients and origin', () => {
  const d = build(demo(), 'mezcla-demo');
  assert.equal(row(d, 'energy_kcal').per100g.text, '474'); // 0.6·590 + 0.4·300
  assert.equal(row(d, 'saturated_fat_g').per100g.text, '4,2');
  assert.deepEqual(d.front.seals, ['energy', 'saturated_fat']); // oil in the raisins
  assert.equal(d.ingredients.text, '{maní}, pasas (pasas, aceite de maravilla)');
  assert.equal(d.contains.text, 'maní');
  assert.equal(d.mayContain.text, 'frutos de cáscara, soya, sésamo');
  assert.equal(d.packer.title, 'ELABORADO Y ENVASADO POR:');
  assert.equal(d.packer.text, 'Empresa Demo SpA, Calle Ficticia 123, Ciudad Demo, Chile.');
  assert.deepEqual(d.origin, { title: 'ORIGEN:', text: 'Chile' });
  assert.deepEqual(d.nutrition.columns, { per100g: '100 g', perServing: 'Porción' });
  assert.equal(d.nutrition.servingsPerPackage.text, '5');
  assert.deepEqual(d.variant, [{ component: 'mani-tostado', used: 'mani-tostado' }, { component: 'pasas-con-aceite', used: 'pasas-con-aceite' }]);
  assert.ok(codes(d).includes('assumed_zero:monounsaturated_fat_g'));
});

test('mix: origin grouped by country and the previous texts as options', () => {
  const store = withProduct(demo(), 'pasas-con-aceite', (p) => { p.composition.country_of_origin = 'Argentina'; return p; });
  const d = build(store, 'mezcla-demo', {}, { mixPackerTitle: 'in_country', mixOriginTitle: 'long', servingColumnTitle: 'one' });
  assert.equal(d.origin.text, 'Chile (maní); Argentina (pasas)');
  assert.equal(d.origin.title, 'ORIGEN DE LOS INGREDIENTES:');
  assert.equal(d.packer.title, 'ELABORADO Y ENVASADO EN CHILE POR:');
  assert.equal(d.packer.text, 'Empresa Demo SpA, Calle Ficticia 123, Ciudad Demo.');
  assert.equal(d.nutrition.columns.perServing, '1 porción');
});

test('mix: missing origin of a component is named, the rest is printed', () => {
  const store = withProduct(demo(), 'pasas-con-aceite', (p) => { p.composition.country_of_origin = null; return p; });
  const d = build(store, 'mezcla-demo');
  assert.equal(d.origin.text, 'Chile (maní)');
  assert.ok(d.blocking.ask.includes('pasas-con-aceite/missing_origin'));
  assert.match(d.alerts.find((a) => a.code === 'pasas-con-aceite/missing_origin').message, /\(en pasas\)/);
});

test('mix: origin given for a component (recipe or print time) replaces its record and clears its alert', () => {
  const noOrigin = withProduct(demo(), 'pasas-con-aceite', (p) => { p.composition.country_of_origin = null; return p; });
  const inRecipe = withProduct(noOrigin, 'mezcla-demo', (p) => { p.recipe.components[1].country_of_origin = 'Argentina'; return p; });
  const a = build(inRecipe, 'mezcla-demo');
  assert.equal(a.origin.text, 'Chile (maní); Argentina (pasas)');
  assert.ok(!codes(a).includes('pasas-con-aceite/missing_origin'));
  // print time wins over the recipe and over the record
  const b = build(inRecipe, 'mezcla-demo', { origin: { 'mani-tostado': 'Argentina' } });
  assert.equal(b.origin.text, 'Argentina');
  // a print-time origin also covers a component whose record has none
  assert.equal(build(noOrigin, 'mezcla-demo', { origin: { 'pasas-con-aceite': 'Chile' } }).origin.text, 'Chile');
});

test('mix: a variant must be a listed alternative; without the record of an ingredient, it prints without table or ingredients', () => {
  const store = withProduct(demo(), 'mezcla-demo', (p) => { p.recipe.components[1].alternatives = ['pasas-morenas']; return p; });
  assert.throws(() => build(store, 'mezcla-demo', { variant: { 'pasas-con-aceite': 'otra' } }));
  const d = build(store, 'mezcla-demo', { variant: { 'pasas-con-aceite': 'pasas-morenas' } });
  assert.equal(d.incomplete, false);
  assert.deepEqual(d.blocking.review, ['missing_component:pasas-morenas']);
  assert.deepEqual([d.nutrition, d.ingredients, d.seals.unknown], [null, null, true]);
  assert.ok(d.contains.ids.includes('peanut'));   // the known allergens still print
});

test('net weight can be given at print time', () => {
  const d = build(demo(), 'mani-tostado', { netWeightG: 250 });
  assert.equal(d.front.netWeight.text, '250 g');
  assert.equal(d.nutrition.servingsPerPackage.text, 'aprox. 8');
});

test('inconsistent data must be reviewed; a confirmation releases it', () => {
  let store = withProduct(demo(), 'mani-tostado', (p) => { p.nutrition.per_100g.energy_kcal.value = 400; return p; });
  let d = build(store, 'mani-tostado');
  assert.deepEqual(d.blocking.review, ['inconsistent_energy']);
  assert.match(d.alerts.find((a) => a.code === 'inconsistent_energy').detail, /calculada .* 597 kcal \(49,3 %\)/);
  store = withProduct(store, 'mani-tostado', (p) => {
    p.confirmed_alerts = [{ alert: 'inconsistent_energy', decision: 'supplier_confirmed', date: '2026-10-27' }];
    return p;
  });
  d = build(store, 'mani-tostado');
  assert.deepEqual(d.blocking.review, []);
  assert.equal(d.alerts.find((a) => a.code === 'inconsistent_energy').confirmed.decision, 'supplier_confirmed');
});

test('missing data asks before printing', () => {
  const store = withProduct(demo(), 'mani-tostado', (p) => {
    p.composition.country_of_origin = null;
    p.composition.may_contain = null;
    delete p.nutrition.per_100g.sodium_mg;
    p.presentations[0].barcode = null;
    p.ring_color = null;
    return p;
  });
  const d = build(store, 'mani-tostado');
  assert.deepEqual(d.blocking.ask.sort(), ['missing_barcode', 'missing_may_contain', 'missing_nutrient:sodium_mg', 'missing_origin']);
  assert.deepEqual(d.blocking.review, []);
  assert.equal(d.origin.text, null);
  assert.equal(d.mayContain.text, null);
  assert.ok(codes(d).includes('missing_ring_color'));
});

test('reference data (not from the supplier) is flagged once per source', () => {
  const store = withProduct(demo(), 'mani-tostado', (p) => {
    p.sources.push({ id: 'usda', level: 3, kind: 'reference_table', from: 'USDA FoodData Central', date: '2026-10-27' });
    p.nutrition.per_100g.sodium_mg.source = 'usda';
    p.nutrition.per_100g.dietary_fiber_g.source = 'usda';
    return p;
  });
  const d = build(store, 'mani-tostado');
  const a = d.alerts.find((x) => x.code === 'reference_data:usda');
  assert.deepEqual(a.fields, ['dietary_fiber_g', 'sodium_mg']);
  assert.equal(a.print, 'ask');
});

test('claims are checked against the seals and what was added', () => {
  const store = withProduct(demo(), 'almendras-chocolate', (p) => { p.highlight = ['SNACK SALUDABLE', 'SIN AZÚCAR AÑADIDA']; return p; });
  const d = build(store, 'almendras-chocolate');
  assert.deepEqual(d.blocking.review, ['claim_health:highlight', 'claim_no_added_sugar_false:highlight', 'claim_same_nutrient:highlight:sugars']);
});

test('removing a seal that is due needs a recorded decision and keeps the slogan with seals', () => {
  const store = withProduct(demo(), 'pasas-con-aceite', (p) => {
    p.confirmed_alerts = [{ alert: REMOVE_SEAL('energy'), decision: 'remove_seal', date: '2026-10-27', note: 'La empresa asume el riesgo' }];
    return p;
  });
  const d = build(store, 'pasas-con-aceite');
  assert.deepEqual(d.seals.due, ['energy']);
  assert.deepEqual(d.front.seals, []);
  assert.equal(d.front.slogan, 'SABOR EN CADA BOCADO');
  const a = d.alerts.find((x) => x.code === 'seal_removed:energy');
  assert.equal(a.kind, 'regulatory');
  assert.equal(a.confirmed.note, 'La empresa asume el riesgo');
});

test('management-only products have no label', () => {
  assert.throws(() => build(demo(), 'salsa-demo'), /management-only/);
});

test('arreglo 7: a composition field from another source is named in the reference-data alert', () => {
  const store = withProduct(demo(), 'mani-tostado', (p) => {
    p.sources.push({ id: 'ref', level: 4, kind: 'market_reference', from: 'Ficha de otra marca (demo)', date: '2026-11-10' });
    p.composition.field_sources = { ingredients: 'ref', contains: 'ref' };
    return p;
  });
  const a = build(store, 'mani-tostado').alerts.find((x) => x.code === 'reference_data:ref');
  assert.deepEqual(a.fields, ['ingredientes', 'CONTIENE']);
  assert.match(a.detail, /ingredientes, CONTIENE/);
  // Without field_sources nothing changes (the records of before stay valid).
  assert.ok(!build(demo(), 'mani-tostado').alerts.some((x) => x.code.startsWith('reference_data')));
});

test('arreglo 8: a barcode with a wrong check digit is not drawn and asks for a review', () => {
  const store = withProduct(demo(), 'mani-tostado', (p) => { p.presentations[0].barcode = '0000000000001'; return p; });
  const d = build(store, 'mani-tostado');
  const a = d.alerts.find((x) => x.code === 'invalid_barcode');
  assert.ok(a && a.print === 'review');
  assert.equal(d.barcode, null);
  assert.ok(!d.alerts.some((x) => x.code === 'missing_barcode'));
});

// ---- Infusiones y especias sin tabla, preparación, salud, chocolate (18-12-2026, decisiones-3 (67)) ----
/** Una infusión de una sola planta a partir de la ficha del maní (datos ficticios). */
function infusion(store, change = (p) => p) {
  return withProduct(store, 'mani-tostado', (p) => change(Object.assign(p, {
    product_name: 'Hierba demo', description: ['HIERBA DEMO'], highlight: [], nutrition_exempt: 'stimulant',
    composition: { ...p.composition, ingredients: 'hojas de hierba demo (Planta ficticia)', contains: [], usage_instructions: '1 cucharadita en 1 taza de agua hirviendo' },
    nutrition: { serving: null, per_100g: {} },
  })));
}

test('an infusion with no other ingredients goes without table, seals or table alerts', () => {
  const d = build(infusion(demo()), 'mani-tostado');
  assert.equal(d.nutrition, null);
  assert.deepEqual(d.tableExemption, { kind: 'stimulant', applies: true, voluntary: false });
  assert.deepEqual(d.front.seals, []);
  assert.ok(!codes(d).some((c) => /^(missing_nutrient|missing_serving|seal_unknown|missing_preparation)/.test(c)), codes(d).join());
  // The other labels keep exactly the same data (their key does not change)
  assert.ok(!('tableExemption' in build(demo(), 'mani-tostado')));
});

test('an exempt product with other ingredients needs the table; an infusion without preparation is warned', () => {
  const d = build(infusion(demo(), (p) => { p.composition.ingredients = 'té verde, aroma natural de frutilla'; return p; }), 'mani-tostado');
  const a = d.alerts.find((x) => x.code === 'exempt_other_ingredients');
  assert.equal(a.print, 'review');
  assert.deepEqual(a.params.words, ['aroma']);
  // Without values there is no table to print, but it is asked for
  assert.equal(d.nutrition, null);
  assert.ok(codes(d).includes('missing_serving') && codes(d).includes('missing_nutrient:energy_kcal'));
  const s = build(infusion(demo(), (p) => { p.composition.usage_instructions = null; return p; }), 'mani-tostado');
  assert.equal(s.alerts.find((x) => x.code === 'missing_preparation').print, 'ask');
  // A spice does not need a preparation
  assert.ok(!codes(build(infusion(demo(), (p) => { p.nutrition_exempt = 'spice'; p.composition.usage_instructions = null; return p; }), 'mani-tostado')).includes('missing_preparation'));
});

test('voluntary table: only with the supplier\'s data, and the user can leave it out', () => {
  const conTabla = (store) => infusion(store, (p) => { p.nutrition = structuredClone(demo().products.get('mani-tostado').nutrition); return p; });
  const d = build(conTabla(demo()), 'mani-tostado');
  assert.ok(d.nutrition?.rows.length);
  assert.equal(d.tableExemption.voluntary, true);
  const fuera = build(withProduct(conTabla(demo()), 'mani-tostado', (p) => { p.label_parts = { table: false }; return p; }), 'mani-tostado');
  assert.equal(fuera.nutrition, null);
  const internet = withProduct(conTabla(demo()), 'mani-tostado', (p) => { p.sources[0].level = 3; return p; });
  assert.equal(build(internet, 'mani-tostado').nutrition, null);
});

test('health uses, «sin azúcar añadida» and chocolate without cocoa butter are warned', () => {
  const salud = build(infusion(demo(), (p) => { p.composition.usage_instructions = 'Beber 3 tazas al día'; return p; }), 'mani-tostado');
  const a = salud.alerts.find((x) => x.code.startsWith('claim_health_use'));
  assert.equal(a.print, 'review');
  assert.match(a.message, /tazas al día/);
  const azucar = build(withProduct(demo(), 'mani-tostado', (p) => { p.highlight = ['SIN AZÚCAR AÑADIDA']; return p; }), 'mani-tostado');
  assert.ok(codes(azucar).includes('claim_no_added_sugar_phrase:highlight'));
  const choco = (level) => build(withProduct(demo(), 'mani-tostado', (p) => {
    p.description = ['MANÍ CON', 'CHOCOLATE DE LECHE']; p.composition.ingredients = 'cobertura (azúcar, grasa vegetal, cacao, {leche}), {maní}';
    p.sources[0].level = level; return p;
  }), 'mani-tostado');
  assert.equal(choco(1).alerts.find((x) => x.code === 'chocolate_no_cocoa_butter').print, 'ask');
  assert.ok(!codes(choco(4)).includes('chocolate_no_cocoa_butter'));   // datos de internet: no
});

// ---- La etiqueta se puede imprimir siempre (23-12-2026, decisiones-3 (70) 4 B) ----
const sinDatos = (store, id, product_name, x = {}) => {
  const p = { format_version: 1, id, type: 'simple', status: 'pending', product_name, description: [product_name.toUpperCase()], ring_color: '#2B7D35',
    presentations: [{ net_weight_g: 50, container: 'small_pouch', barcode: null }], ...x };
  return { ...store, products: new Map([...store.products, [id, p]]) };
};

test('a record without data prints with what there is, one alert says it and the slogan is the one allowed with seals', () => {
  const store = sinDatos(demo(), 'x', 'Producto de fantasía');
  const d = build(store, 'x');
  assert.equal(d.incomplete, false);
  assert.deepEqual([d.nutrition, d.ingredients, d.contains.text, d.mayContain.text, d.origin.text], [null, null, null, null, null]);
  assert.equal(d.front.netWeight.text, '50 g');
  assert.deepEqual(codes(d).sort(), ['missing_barcode', 'pending']);
  assert.equal(d.front.slogan, store.company.slogan.with_seals);
  assert.equal(d.seals.unknown, true);
  assert.equal(store.products.get('x').composition, undefined);   // the record is not touched
  // The labels that already had their data keep exactly the same data
  assert.ok(!('unknown' in build(demo(), 'mani-tostado').seals));
});

test('a known herb or spice without data gets its ingredients from its name and goes without table', () => {
  const store = sinDatos(demo(), 'x', 'Flor de Jamaica');
  const d = build(store, 'x');
  assert.equal(d.ingredients.plain, 'flor de Jamaica (Hibiscus sabdariffa)');
  assert.deepEqual(d.tableExemption, { kind: 'stimulant', applies: true, voluntary: false });
  assert.equal(d.nutrition, null);
  assert.equal(d.front.slogan, store.company.slogan.no_seals);
  assert.ok(codes(d).includes('missing_preparation') && codes(d).includes('missing_origin') && !codes(d).includes('pending'));
});

test('a mix without its recipe, or with an ingredient without data, prints without a partial table', () => {
  const mix = build(sinDatos(demo(), 'x', 'Mix del cliente', { type: 'mix' }), 'x');
  assert.deepEqual([mix.incomplete, mix.nutrition, mix.ingredients, mix.seals.unknown], [false, null, null, true]);
  let store = sinDatos(demo(), 'sin', 'Producto de fantasía');
  store = withProduct(store, 'mezcla-demo', (p) => { p.recipe.components[1] = { ...p.recipe.components[1], product: 'sin' }; return p; });
  const d = build(store, 'mezcla-demo');
  assert.deepEqual([d.nutrition, d.ingredients], [null, null]);
  assert.ok(codes(d).includes('sin/pending'));
  assert.ok(!codes(d).some((c) => c.startsWith('missing_nutrient')), codes(d).join());
});

test('a table without a serving never repeats the values of 100 g as those of a serving', () => {
  const d = build(withProduct(demo(), 'mani-tostado', (p) => { p.nutrition.serving = null; return p; }), 'mani-tostado');
  assert.ok(d.nutrition.rows.every((r) => r.per100g && r.perServing === null));
});
