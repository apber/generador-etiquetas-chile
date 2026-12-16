// Datos de internet en una ficha (16-12-2026): llenar una ficha sin datos con un alimento de referencia, completar las
// filas que faltan y guardar la tabla de referencia junto a la del proveedor (para elegirla en la receta de una mezcla).
// Nunca reemplaza un dato del proveedor. Sin estado: funciona igual en el navegador y en Node.

import { NUTRIENT_KEYS } from '../nutrients.js';

/** ¿La tabla de la ficha viene de una referencia (nivel 3 o 4)? Se reconoce por la fuente de la energía. */
export function hasReferenceTable(p) {
  if (!p || p.type !== 'simple' || p.status === 'pending') return false;
  const id = p.nutrition?.per_100g?.energy_kcal?.source;
  return Boolean((p.sources ?? []).find((s) => s.id === id && s.level >= 3));
}

const values = (per100g, source) => Object.fromEntries(NUTRIENT_KEYS.filter((k) => per100g[k] != null).map((k) => [k, { value: per100g[k], source }]));

/** Fuente de un alimento de referencia. food: de la biblioteca o de la búsqueda (from, link y note ya armados). */
const sourceOf = (food, id, date) => ({ id, level: 3, kind: 'reference_table', from: food.source.from, date, files: [],
  ...(food.source.link ? { link: food.source.link } : {}), note: food.source.note });

/** La tabla de un alimento de referencia como se guarda en nutrition_reference. */
export function referenceTable(food, date) {
  return { nutrition: { serving: { ...food.serving, source: 'ref' }, per_100g: values(food.per_100g, 'ref') }, sources: [sourceOf(food, 'ref', date)] };
}

/** La tabla de referencia que ya tiene la ficha (para guardarla cuando llegan los datos del proveedor), o null. */
export function keepReferenceTable(p) {
  if (p?.nutrition_reference) return p.nutrition_reference;
  if (!hasReferenceTable(p)) return null;
  const used = new Set([p.nutrition.serving?.source, ...Object.values(p.nutrition.per_100g).map((v) => v.source)]);
  const re = (id) => (id == null ? id : `ref-${id}`);   // otros nombres: las fuentes del proveedor también se llaman f1, f2…
  return {
    nutrition: {
      ...(p.nutrition.serving ? { serving: { ...p.nutrition.serving, ...(p.nutrition.serving.source ? { source: re(p.nutrition.serving.source) } : {}) } } : {}),
      per_100g: Object.fromEntries(Object.entries(p.nutrition.per_100g).map(([k, v]) => [k, { ...v, source: re(v.source) }])),
    },
    sources: (p.sources ?? []).filter((s) => used.has(s.id)).map((s) => ({ ...s, id: re(s.id) })),
  };
}

/** La ficha con su tabla de referencia en vez de la del proveedor (ingredientes, alérgenos y origen no cambian). */
export function withReferenceTable(p) {
  const r = p?.nutrition_reference;
  if (!r) return p;
  return { ...p, nutrition: r.nutrition, sources: [...(p.sources ?? []), ...r.sources] };
}

/** Lo que más declaran en «Puede contener» los productos de la empresa con datos del proveedor (lectura estricta), o null. */
export function usualMayContain(products, catalog) {
  const tree = new Set(catalog.allergens.filter((a) => a.group === 'tree_nuts').map((a) => a.id));
  const count = new Map();
  for (const p of products) {
    const m = p.composition?.may_contain;
    if (p.type !== 'simple' || p.status === 'pending' || hasReferenceTable(p) || !m?.length) continue;
    // Con lo que contiene y con «frutos de cáscara» en vez de cada uno: así se ve que es la misma lista del proveedor
    const k = [...new Set([...m, ...(p.composition.contains ?? [])].map((id) => (tree.has(id) ? 'tree_nuts' : id)))].sort().join(',');
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const [best] = [...count].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
  return best ? best[0].split(',') : null;
}

/**
 * Llena una ficha sin datos con un alimento de referencia. usual: usualMayContain (o null: queda «Puede contener» por
 * completar). El origen no se inventa: queda por completar.
 */
export function fillRecord(p, food, { date, usual = null }) {
  const may = usual && usual.filter((id) => !food.contains.includes(id));
  return {
    ...p, status: 'active',
    description: p.description ?? [p.product_name.toUpperCase()],
    composition: {
      ingredients: food.ingredients, name_as_ingredient: food.name, contains: food.contains, may_contain: may, added: food.added,
      country_of_origin: null, in_shell: false, storage: null, usage_instructions: null, extra_text: null, supplier_shelf_life: null,
      source: 'ref-ing',
    },
    nutrition: { serving: { ...food.serving, source: 'ref' }, per_100g: values(food.per_100g, 'ref') },
    sources: [sourceOf(food, 'ref', date), { id: 'ref-ing', level: 4, kind: 'market_reference', date, files: [],
      from: 'Ingredientes típicos (lectura estricta)',
      note: `Sin la bolsa del proveedor.${may ? ' PUEDE CONTENER: lo que más declaran los otros productos de la empresa.' : ''}` }],
  };
}

/** Completa solo las filas de la tabla que faltan (y la porción). Devuelve { record, filled: [claves] }. */
export function fillMissing(p, food, { date }) {
  const have = p.nutrition?.per_100g ?? {};
  const filled = NUTRIENT_KEYS.filter((k) => !have[k] && food.per_100g[k] != null && k !== 'dietary_fiber_g');
  const serving = p.nutrition?.serving ?? null;
  if (!filled.length && serving) return { record: p, filled };
  const per = { ...have, ...values(Object.fromEntries(filled.map((k) => [k, food.per_100g[k]])), 'ref') };
  return { filled: serving ? filled : [...filled, 'serving'],
    record: { ...p, nutrition: { serving: serving ?? { ...food.serving, source: 'ref' }, per_100g: per },
      sources: [...(p.sources ?? []).filter((s) => s.id !== 'ref'), sourceOf(food, 'ref', date)],
      ...(p.field_states ? { field_states: Object.fromEntries(Object.entries(p.field_states).filter(([k]) => !filled.includes(k))) } : {}) } };
}
