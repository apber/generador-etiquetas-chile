// Builds everything a label needs from a product record: the derived data
// (table, servings, seals, slogan, allergens, packer and origin text) and the alerts.
// Nothing here is stored back in the record.

import { DEFAULT_DECIMALS, formatPlain, servingsPerPackage } from './rounding.js';
import { NUTRIENT_KEYS, valuesOf, mixValues, nutritionTable, declaredValues, checkValues } from './nutrients.js';
import { evaluateSeals, LIMITS_SOLID } from './seals.js';
import { catalogIndex, cleanMayContain, allergenNames, mixAllergens } from './allergens.js';
import { componentAsIngredient, formatProblems, segments, startsWithAllergen, wordCount, plainText } from './ingredients.js';
import { checkClaims, chocolateWithoutCocoaButter, notOnlyPlants } from './claims.js';
import { isValidEan13 } from './ean13.js';
import { ALERT_TEXTS, LABEL_TEXT, SEAL_NAMES } from './i18n/es.js';
import { withReferenceTable } from './reference/record.js';
import { workingRecord } from './working-record.js';

export const DEFAULT_OPTIONS = {
  decimals: DEFAULT_DECIMALS,
  /** 'when_not_exact' (default) or 'when_rounded_up' (legal minimum). */
  servingsApprox: 'when_not_exact',
  /**
   * Mix packer line: 'plain' (default since 29-10-2026: "ELABORADO Y ENVASADO POR:" and the country at the end of
   * the address, as in simple products) or 'in_country' ("ELABORADO Y ENVASADO EN CHILE POR:", address without country).
   */
  mixPackerTitle: 'plain',
  /** Mix origin title: 'short' ("ORIGEN:", default since 29-10-2026) or 'long' ("ORIGEN DE LOS INGREDIENTES:"). */
  mixOriginTitle: 'short',
  /** Title of the per-serving column of the table: 'short' ("Porción", default since 29-10-2026) or 'one' ("1 porción"). */
  servingColumnTitle: 'short',
  limits: LIMITS_SOLID,
};

/**
 * kind: missing | inconsistent | reference | regulatory | info
 * print: 'ask' (warn; "Imprimir igual" / "Cancelar"), 'review' (fix it or confirm it first), 'none'.
 */
const ALERT_META = {
  missing_origin: ['missing', 'ask'],
  missing_ingredients: ['missing', 'ask'],
  missing_contains: ['missing', 'ask'],
  missing_may_contain: ['missing', 'ask'],
  missing_nutrient: ['missing', 'ask'],
  missing_serving: ['missing', 'review'],
  missing_edible_part: ['missing', 'ask'],
  missing_component: ['missing', 'review'],
  missing_ring_color: ['missing', 'none'],
  missing_barcode: ['missing', 'ask'],
  invalid_barcode: ['inconsistent', 'review'],
  seal_unknown: ['missing', 'review'],
  inconsistent_energy: ['inconsistent', 'review'],
  inconsistent_fat_parts: ['inconsistent', 'review'],
  inconsistent_fat_parts_low: ['inconsistent', 'ask'],
  inconsistent_sugars: ['inconsistent', 'review'],
  inconsistent_over_100g: ['inconsistent', 'review'],
  inconsistent_ingredients_format: ['inconsistent', 'review'],
  reference_data: ['reference', 'ask'],
  claim_health: ['regulatory', 'review'],
  claim_no_sugar_added: ['regulatory', 'review'],
  claim_no_sugar_natural: ['regulatory', 'review'],
  claim_no_added_sugar_false: ['regulatory', 'review'],
  claim_no_salt_false: ['regulatory', 'review'],
  claim_same_nutrient: ['regulatory', 'review'],
  claim_no_added_sugar_phrase: ['regulatory', 'review'],
  claim_health_use: ['regulatory', 'review'],
  chocolate_no_cocoa_butter: ['regulatory', 'ask'],
  exempt_other_ingredients: ['regulatory', 'review'],
  missing_preparation: ['missing', 'ask'],
  seal_removed: ['regulatory', 'none'],
  over_limit_not_added: ['info', 'none'],
  fiber_omitted: ['info', 'none'],
  assumed_zero: ['info', 'none'],
  component_storage: ['info', 'none'],
  serving_exceeds_package: ['info', 'none'],
  inactive: ['info', 'ask'],
  pending: ['missing', 'review'],
};

/** Decision code that removes a seal that is due: confirmed_alerts[].alert = "remove_seal:<seal id>". */
export const REMOVE_SEAL = (seal) => `remove_seal:${seal}`;

function makeAlert(base, suffix, params, owner, fields = []) {
  const [kind, print] = ALERT_META[base];
  const texts = ALERT_TEXTS[base];
  const ownCode = suffix ? `${base}:${suffix}` : base;
  const code = params.component ? `${params.component}/${ownCode}` : ownCode;
  const decision = owner?.confirmed_alerts?.find((a) => a.alert === ownCode);
  return {
    code,
    kind,
    print: decision && print !== 'none' ? 'none' : print,
    confirmed: decision ? { decision: decision.decision, date: decision.date, note: decision.note } : null,
    fields,
    params,
    message: texts.message(params),
    detail: texts.detail(params),
  };
}

/** Names of the composition fields in the reference-data alert. */
const COMPOSITION_FIELD_NAMES = {
  ingredients: 'ingredientes', contains: 'CONTIENE', may_contain: 'PUEDE CONTENER',
  country_of_origin: 'origen', storage: 'conservación', usage_instructions: 'instrucciones de uso',
};

/** Composition, values and alerts of one simple record (as a product or as a mix component). */
function simpleData(product, ctx) {
  const comp = product.composition ?? {};
  const alerts = [];
  const where = ctx ? { component: product.id, componentName: comp.name_as_ingredient ?? product.product_name } : {};
  const add = (base, suffix, params = {}, fields = []) => alerts.push(makeAlert(base, suffix, { ...where, ...params }, product, fields));

  // Without any data yet, one alert says it all (instead of one per missing datum)
  if (product.status === 'pending') {
    add('pending');
    return { product, comp, values: valuesOf(product), alerts };
  }
  if (comp.ingredients == null) add('missing_ingredients', null, {}, ['composition.ingredients']);
  else if (formatProblems(comp.ingredients).length) add('inconsistent_ingredients_format', null, {}, ['composition.ingredients']);
  if (comp.contains == null) add('missing_contains', null, {}, ['composition.contains']);
  if (comp.may_contain == null) add('missing_may_contain', null, {}, ['composition.may_contain']);
  if (comp.country_of_origin == null) add('missing_origin', null, {}, ['composition.country_of_origin']);

  const values = valuesOf(product);
  for (const c of checkValues(values)) add(`inconsistent_${c.check}`, null, c.data, c.fields.map((f) => `nutrition.per_100g.${f}`));

  // Data from sources below level 1 (reference data)
  const sources = new Map((product.sources ?? []).map((s) => [s.id, s]));
  const bySource = new Map();
  const note = (sourceId, field) => {
    const s = sources.get(sourceId);
    if (!s || s.level === 1) return;
    if (!bySource.has(s.id)) bySource.set(s.id, { source: s, fields: [] });
    bySource.get(s.id).fields.push(field);
  };
  // Arreglo 7 (04-11-2026): a composition field may come from another source than the rest (field_sources).
  const own = comp.field_sources ?? {};
  if (comp.source && Object.keys(COMPOSITION_FIELD_NAMES).some((f) => !own[f])) note(comp.source, 'composición');
  for (const [f, id] of Object.entries(own)) if (id !== comp.source) note(id, COMPOSITION_FIELD_NAMES[f] ?? f);
  if (product.nutrition?.serving?.source) note(product.nutrition.serving.source, 'porción');
  for (const key of NUTRIENT_KEYS) {
    const v = product.nutrition?.per_100g?.[key];
    if (v) note(v.source, key);
  }
  for (const { source, fields } of bySource.values()) {
    add('reference_data', source.id, { level: source.level, from: source.from, fields }, fields);
  }

  return { product, comp, values, alerts };
}

/** Texts for the ingredients panel from contains / may contain ids. */
function allergenTexts(containsIds, mayIds, index) {
  const containsNames = allergenNames(containsIds, containsIds, index);
  const mayNames = allergenNames(mayIds, containsIds, index);
  return {
    contains: { ids: containsIds, names: containsNames, text: containsNames.length ? containsNames.join(', ') : null },
    mayContain: { ids: mayIds, names: mayNames, text: mayNames.length ? mayNames.join(', ') : null },
  };
}

/** Exempt kinds (product.nutrition_exempt): 'stimulant' = tea, herbs or flowers for infusion; 'spice'. */
export const TABLE_EXEMPT_KINDS = ['stimulant', 'spice'];
const MANDATORY_ROWS = ['energy_kcal', 'protein_g', 'total_fat_g', 'available_carbohydrates_g', 'total_sugars_g', 'sodium_mg'];

/**
 * Exemption from the nutrition table (RSA art. 115 b ii; 18-12-2026, decisiones-3 (67) 1 A + C): an infusion or a
 * spice with no other ingredients goes without a table; with other ingredients (strict reading) it needs one. A
 * voluntary table is printed only with reliable data (the supplier's or an earlier label: source level 1 or 2) and
 * unless the user left it out (label_parts.table = false).
 * Returns null (not exempt) or { kind, applies, otherIngredients, voluntary }.
 */
export function tableExemption(product, ingredients = product.composition?.ingredients ?? null) {
  const kind = product.type === 'simple' ? product.nutrition_exempt : null;
  if (!TABLE_EXEMPT_KINDS.includes(kind)) return null;
  const otherIngredients = notOnlyPlants(ingredients);
  const sources = new Map((product.sources ?? []).map((x) => [x.id, x]));
  const reliable = (src) => (src == null ? true : (sources.get(src)?.level ?? 9) <= 2);
  const n = product.nutrition ?? {};
  const hasTable = Boolean(n.serving) && MANDATORY_ROWS.every((k) => n.per_100g?.[k] && reliable(n.per_100g[k].source)) && reliable(n.serving?.source);
  return { kind, applies: otherIngredients.length === 0, otherIngredients, voluntary: hasTable && product.label_parts?.table !== false };
}

/**
 * store: { company, products: Map(id -> record), catalog }
 * request: { productId, presentation (index, default 0), netWeightG (override), variant: { componentId: alternativeId } }
 * Returns the label data with alerts; never writes to the records.
 */
export function buildLabelData(store, request, options = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const { company, products, catalog } = store;
  // A record without data yet (status pending) prints with what there is: its name, net weight, packer… (23-12-2026,
  // decisiones-3 (70) 4 B; before, it had no label until its data arrived). The app says what is missing.
  const product = workingRecord(products.get(request.productId));
  if (!product) throw new Error(`Unknown product "${request.productId}"`);
  if (product.type === 'management_only') throw new Error(`"${product.id}" is a management-only product: it has no label`);
  const pending = product.status === 'pending';

  const presentation = product.presentations[request.presentation ?? 0];
  if (!presentation) throw new Error(`"${product.id}" has no presentation ${request.presentation}`);
  const netWeightG = request.netWeightG ?? presentation.net_weight_g;
  const index = catalogIndex(catalog);
  const alerts = [];
  const add = (base, suffix, params = {}, fields = []) => alerts.push(makeAlert(base, suffix, params, product, fields));

  if (product.status === 'inactive') add('inactive');
  if (!product.ring_color) add('missing_ring_color', null, {}, ['ring_color']);
  // A barcode with a wrong check digit is not drawn (impresos-y-etiquetas): «SIN CÓDIGO» and an alert (arreglo 8).
  const barcodeOk = presentation.barcode ? isValidEan13(String(presentation.barcode)) : false;
  if (!presentation.barcode) add('missing_barcode', null, {}, ['presentations.barcode']);
  else if (!barcodeOk) add('invalid_barcode', null, { number: presentation.barcode }, ['presentations.barcode']);

  // --- Composition and values per 100 g ---------------------------------------
  let raw;
  let ingredientsText;
  let containsIds;
  let mayIds;
  let added;
  let origin;
  let storage;
  let inShell = false;
  let edibleGPer100g = null;
  let variantUsed = null;
  let missingIn = new Map(); // nutrient key -> components that lack it (mixes)

  if (product.type === 'simple') {
    const d = simpleData(product, null);
    alerts.push(...d.alerts);
    raw = d.values;
    ingredientsText = d.comp.ingredients ?? null;
    containsIds = d.comp.contains ?? [];
    mayIds = cleanMayContain(containsIds, d.comp.may_contain ?? []);
    added = d.comp.added ?? [];
    origin = { title: LABEL_TEXT.origin, text: d.comp.country_of_origin ?? null };
    storage = d.comp.storage ?? company.default_storage;
    inShell = !!d.comp.in_shell;
    edibleGPer100g = d.comp.edible_g_per_100g ?? null;
  } else {
    // Mix: resolve the variant and the component records
    const variant = request.variant ?? {};
    const chosen = (product.recipe?.components ?? []).map((c, order) => {
      const alt = variant[c.product];
      if (alt && !(c.alternatives ?? []).includes(alt)) throw new Error(`"${alt}" is not an alternative of "${c.product}" in "${product.id}"`);
      // Origin of what was used: the component's own record unless told otherwise, at print time (request.origin)
      // or in the recipe (country_of_origin of the component); a print-time value wins.
      const originOverride = request.origin?.[c.product] ?? (alt ? null : c.country_of_origin ?? null);
      return { recipeProduct: c.product, id: alt ?? c.product, g: c.g_per_100g, order, originOverride, table: c.table };
    });
    variantUsed = chosen.map((c) => ({ component: c.recipeProduct, used: c.id }));
    if (pending) add('pending');   // a mix without its recipe yet
    // A component without a record or without data leaves the mix without its table and ingredient list (a partial one
    // would be wrong), but the label still prints (23-12-2026)
    const missingComponents = new Set(chosen.filter((c) => !products.get(c.id)).map((c) => c.id));
    for (const id of missingComponents) add('missing_component', id, { componentId: id });
    const recordOf = (id) => workingRecord(products.get(id) ?? { id, type: 'simple', status: 'pending', product_name: id });

    // Heaviest first; ties keep the recipe order
    const parts = chosen
      // table: 'reference' = the nutrition table kept from a reference (internet) instead of the supplier's
      .map((c) => ({ ...c, data: simpleData(c.table === 'reference' ? withReferenceTable(recordOf(c.id)) : recordOf(c.id), true) }))
      .sort((a, b) => b.g - a.g || a.order - b.order);
    for (const p of parts) {
      // A component's missing origin does not count when the origin was given for the mix
      if (missingComponents.has(p.id)) continue;   // already said by missing_component
      alerts.push(...p.data.alerts.filter((a) => !(p.originOverride && a.code === `${p.id}/missing_origin`)));
    }
    const noData = new Set(parts.filter((p) => p.data.product.status === 'pending').map((p) => p.id));

    const mixed = mixValues(parts.map((p) => ({ id: p.id, values: p.data.values, g: p.g })));
    raw = parts.length ? mixed.values : {};
    if (mixed.fiberOmitted) add('fiber_omitted', null, { components: mixed.fiberOmitted });
    for (const z of mixed.assumedZero) add('assumed_zero', z.key, z);
    missingIn = new Map(mixed.missing.map((m) => [m.key, m.components.filter((id) => !noData.has(id))]));

    const named = parts.map((p) => ({ p, name: p.data.comp.name_as_ingredient ?? p.data.product.product_name }));
    const known = named.filter(({ p }) => p.data.comp.ingredients != null);
    ingredientsText = parts.length && known.length === parts.length
      ? known.map(({ p, name }) => componentAsIngredient(name, p.data.comp.ingredients)).join(', ')
      : null;

    const al = mixAllergens(parts.map((p) => ({
      id: p.id,
      contains: p.data.comp.contains,
      mayContain: p.data.comp.may_contain,
      mainIsAllergen: p.data.comp.ingredients != null && startsWithAllergen(p.data.comp.ingredients),
    })));
    containsIds = al.contains;
    mayIds = al.mayContain;

    added = parts.flatMap((p) => (p.data.comp.added ?? []).map((a) => ({ ...a, ingredient: `${a.ingredient} (${named.find((n) => n.p === p).name})` })));

    // Origin of the ingredients, grouped by country
    const byCountry = new Map();
    for (const { p, name } of named) {
      const country = p.originOverride ?? p.data.comp.country_of_origin;
      if (!country) continue;
      if (!byCountry.has(country)) byCountry.set(country, []);
      byCountry.get(country).push(name);
    }
    const originText = byCountry.size === 0 ? null
      : byCountry.size === 1 && [...byCountry.values()][0].length === named.length ? [...byCountry.keys()][0]
      : [...byCountry].map(([country, names]) => `${country} (${names.join(', ')})`).join('; ');
    origin = { title: opts.mixOriginTitle === 'long' ? LABEL_TEXT.originOfIngredients : LABEL_TEXT.origin, text: originText };

    storage = product.composition?.storage ?? company.default_storage;
    for (const { p, name } of named) {
      const s = p.data.comp.storage;
      if (s && s !== storage) add('component_storage', p.id, { componentName: name, storage: s });
    }
  }

  // --- Exemption from the table (infusions and spices; 18-12-2026) ------------------
  const exemption = product.type === 'simple' ? tableExemption(product, ingredientsText) : null;
  if (exemption && !exemption.applies) add('exempt_other_ingredients', null, { words: exemption.otherIngredients }, ['composition.ingredients']);
  // An infusion must say how to prepare it (RSA art. 107 l: modo de empleo, incluida la reconstitución)
  if (!pending && exemption?.kind === 'stimulant' && !product.composition?.usage_instructions) add('missing_preparation', null, {}, ['composition.usage_instructions']);
  const exemptNoTable = Boolean(exemption?.applies && !exemption.voluntary);
  // Without any value there is no table to print: a missing part is left out, like the lines of the panel (23-12-2026)
  const noValues = MANDATORY_ROWS.every((k) => raw[k] === undefined);
  const noTable = exemptNoTable || noValues;

  // --- Nutrition table and servings --------------------------------------------
  const serving = product.nutrition?.serving;
  if (!serving && !exemptNoTable && !pending) add('missing_serving', null, {}, ['nutrition.serving']);
  const servingG = serving?.g ?? 100;
  const table = nutritionTable(raw, servingG, opts.decimals);
  if (!serving) for (const row of table.rows) row.perServing = null;   // never a column «per serving» without a serving
  for (const key of exemptNoTable || pending ? [] : table.missing) {
    const mandatoryBecauseFat = !['energy_kcal', 'protein_g', 'total_fat_g', 'available_carbohydrates_g', 'total_sugars_g', 'sodium_mg'].includes(key);
    const lacking = missingIn.get(key);
    if (lacking && !lacking.length) continue;   // only missing in ingredients without data: their alert says it
    const params = { key, mandatoryBecauseFat };
    if (lacking) Object.assign(params, { component: lacking.join('+'), componentName: lacking.join(', ') });
    add('missing_nutrient', key, params, [`nutrition.per_100g.${key}`]);
  }

  let contentG = netWeightG;
  if (inShell) {
    if (edibleGPer100g) contentG = (netWeightG * edibleGPer100g) / 100;
    else add('missing_edible_part', null, {}, ['composition.edible_g_per_100g']);
  }
  const servings = serving ? servingsPerPackage(contentG, servingG, opts.servingsApprox) : null;
  if (serving && servingG > contentG) add('serving_exceeds_package', null, { serving: servingG, content: formatPlain(Number(contentG.toPrecision(6))) });

  // --- Seals and slogan --------------------------------------------------------
  const declared = declaredValues(raw, opts.decimals);
  // Without a table there are no values to judge the seals by; an exempt product has nothing added (art. 120 bis A)
  const sealEval = exemptNoTable ? [] : evaluateSeals(raw, declared, added, opts.limits);
  const due = sealEval.filter((s) => s.due).map((s) => s.id);
  const removed = [];
  for (const s of sealEval) {
    if (s.unknown) add('seal_unknown', s.id, { seal: s.id, nutrient: s.nutrient, addedBy: s.addedBy });
    if (s.exceeds && !s.evaluated) {
      add('over_limit_not_added', s.id, { seal: s.id, nutrient: s.nutrient, value: formatPlain(s.declared), limit: s.limit });
    }
    if (s.due) {
      const decision = product.confirmed_alerts?.find((a) => a.alert === REMOVE_SEAL(s.id) && a.decision === 'remove_seal');
      if (decision) {
        removed.push(s.id);
        alerts.push({
          ...makeAlert('seal_removed', s.id, { seal: s.id, nutrient: s.nutrient, addedBy: s.addedBy, value: formatPlain(s.declared), limit: s.limit, date: decision.date }, null),
          confirmed: { decision: decision.decision, date: decision.date, note: decision.note },
        });
      }
    }
  }
  const printed = due.filter((id) => !removed.includes(id));
  // Without the table (or, in an exempt product, the ingredients) or with a missing value, it is not known if seals are due: strict reading for the slogan, the one
  // allowed with and without seals (23-12-2026; it costs nothing)
  const sealsUnknown = exemptNoTable ? ingredientsText == null : noValues || sealEval.some((s) => s.unknown);
  // The slogan follows the seals that are due by law, even if one was removed.
  const slogan = due.length || sealsUnknown ? company.slogan.with_seals : company.slogan.no_seals;

  // --- Text checks ---------------------------------------------------------------
  const texts = [
    { where: 'product_name', text: product.product_name },
    ...(product.description ?? []).map((t) => ({ where: 'description', text: t })),
    ...(product.highlight ?? []).map((t) => ({ where: 'highlight', text: t })),
    { where: 'extra_text', text: product.composition?.extra_text },
    { where: 'usage_instructions', text: product.composition?.usage_instructions },
  ];
  const sugarsPerServing = raw.total_sugars_g === undefined ? undefined : (raw.total_sugars_g * servingG) / 100;
  for (const c of checkClaims(texts, { dueSeals: due, added: new Set(added.map((a) => a.nutrient)), sugarsPerServing })) {
    add(c.check, [c.where, c.seal].filter(Boolean).join(':'), { text: c.text, seal: c.seal, word: c.word }, [c.where]);
  }
  // A coating called chocolate without cocoa butter, in the supplier's ingredients (after the photos of the bag)
  if (product.type === 'simple') {
    const comp = product.composition ?? {};
    const src = (product.sources ?? []).find((x) => x.id === (comp.field_sources?.ingredients ?? comp.source));
    const named = [product.product_name, ...(product.description ?? [])];
    if (src?.level === 1 && chocolateWithoutCocoaButter(named, ingredientsText)) add('chocolate_no_cocoa_butter', null, {}, ['composition.ingredients']);
  }

  // --- Packer and origin -----------------------------------------------------------
  const { packer } = company;
  const packerLine = product.type === 'mix'
    ? {
        title: opts.mixPackerTitle === 'plain' ? LABEL_TEXT.madeAndPackedBy : LABEL_TEXT.madeAndPackedIn(packer.country),
        text: opts.mixPackerTitle === 'plain' ? `${packer.name}, ${packer.address}, ${packer.country}.` : `${packer.name}, ${packer.address}.`,
      }
    : { title: LABEL_TEXT.packedBy, text: `${packer.name}, ${packer.address}, ${packer.country}.` };

  const allergenData = allergenTexts(containsIds, mayIds, index);

  return {
    productId: product.id,
    type: product.type,
    incomplete: false,
    variant: variantUsed,
    front: {
      productName: product.product_name,
      description: product.description ?? [],
      highlight: product.highlight ?? [],
      ringColor: product.ring_color ?? null,
      slogan,
      seals: printed,
      sealNames: printed.map((id) => SEAL_NAMES[id]),
      netWeight: { g: netWeightG, text: `${formatPlain(netWeightG)} g` },
    },
    seals: { due, printed, removed, evaluation: sealEval, ...(sealsUnknown ? { unknown: true } : {}) },
    nutrition: noTable ? null : {
      serving: serving ? { g: servingG, householdMeasure: serving.household_measure, text: LABEL_TEXT.serving(serving.household_measure, formatPlain(servingG)) } : null,
      servingsPerPackage: servings ? { ...servings, label: LABEL_TEXT.servingsPerPackage(servings.text), basedOnG: Number(contentG.toPrecision(6)) } : null,
      note: inShell ? LABEL_TEXT.edibleNote : null,
      columns: { per100g: LABEL_TEXT.per100gColumn, perServing: opts.servingColumnTitle === 'one' ? LABEL_TEXT.oneServingColumn : LABEL_TEXT.servingColumn },
      fatBreakdownRequired: table.fatBreakdownRequired,
      rows: table.rows,
      per100gRaw: raw,
    },
    ingredients: ingredientsText == null ? null : {
      text: ingredientsText,
      plain: plainText(ingredientsText),
      segments: segments(ingredientsText),
      words: wordCount(ingredientsText),
    },
    contains: allergenData.contains,
    mayContain: allergenData.mayContain,
    storage,
    usageInstructions: product.composition?.usage_instructions ?? null,
    extraText: product.composition?.extra_text ?? null,
    // Only for exempt products (the other labels keep exactly the same data, so their key does not change)
    ...(exemption ? { tableExemption: { kind: exemption.kind, applies: exemption.applies, voluntary: exemption.voluntary } } : {}),
    packer: packerLine,
    origin,
    healthPermit: company.health_permit.text,
    followUs: company.follow_us ?? null,
    barcode: barcodeOk ? presentation.barcode : null,
    alerts,
    blocking: blocking(alerts),
  };
}

/** Summary for printing: what must be fixed first and what only needs "Imprimir igual". */
function blocking(alerts) {
  return {
    review: alerts.filter((a) => a.print === 'review').map((a) => a.code),
    ask: alerts.filter((a) => a.print === 'ask').map((a) => a.code),
  };
}
