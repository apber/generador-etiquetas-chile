// La ficha de trabajo de un producto que todavía no tiene sus datos (status «pending»; 23-12-2026, decisiones-3 (70)
// punto 4 B): la etiqueta se puede imprimir siempre, con lo que haya. Los datos que faltan quedan en null (= dato que
// falta) y, si el nombre es el de una hierba, infusión o especia conocida, INGREDIENTES lleva el nombre y la especie,
// «Por confirmar». No se guarda nada: el archivo cambia solo cuando la persona escribe, confirma o saca fotos.

import { findPlant } from './reference/plants.js';

/** Fuente de los ingredientes puestos por el nombre de la planta. */
export const PLANT_SOURCE = 'planta';

const NO_COMPOSITION = { ingredients: null, contains: null, may_contain: null, added: [], country_of_origin: null, in_shell: false,
  storage: null, usage_instructions: null, extra_text: null, supplier_shelf_life: null };

/** ¿Los ingredientes de la ficha son los que puso la app por el nombre de la planta (sin tabla ni bolsa leída)? */
export const isPlantRecord = (p) => p?.composition?.source === PLANT_SOURCE && !Object.keys(p.nutrition?.per_100g ?? {}).length;

/** Con todos sus campos, aunque estén vacíos. Las fichas con datos vuelven tal cual (el mismo objeto). */
export function workingRecord(p) {
  if (!p || p.type !== 'simple' || p.status !== 'pending') return p;
  const composition = { ...NO_COMPOSITION, name_as_ingredient: p.product_name.toLowerCase(), ...(p.composition ?? {}) };
  const nutrition = { serving: null, per_100g: {}, ...(p.nutrition ?? {}) };
  const sources = p.sources ?? [];
  const plant = composition.ingredients == null ? findPlant(p.product_name) : null;
  if (!plant) return { ...p, composition, nutrition, sources };
  return {
    ...p, status: 'active', nutrition_exempt: p.nutrition_exempt ?? plant.kind,
    // Una planta sola no lleva alérgenos de la lista (las que sí, como la mostaza, no están en plants.js)
    composition: { ...composition, name_as_ingredient: plant.name, ingredients: plant.ingredients, contains: composition.contains ?? [], source: PLANT_SOURCE },
    nutrition,
    sources: [...sources.filter((s) => s.id !== PLANT_SOURCE), { id: PLANT_SOURCE, level: 4, kind: 'market_reference', from: 'El nombre del producto',
      date: '2026-12-23', files: [], note: 'Ingredientes puestos por la app: el nombre de la planta y su especie (src/reference/plants.js). Por confirmar con la bolsa del proveedor.' }],
    field_states: { ...(p.field_states ?? {}), ingredients: 'unconfirmed' },
  };
}

/**
 * La ficha sin lo que la app puso por el nombre de la planta, si nadie lo confirmó (para cambiarle el nombre: con el
 * nuevo, workingRecord vuelve a decidir). Lo que la persona escribió se conserva. Las demás fichas vuelven tal cual.
 */
export function withoutPlantGuess(p) {
  if (!isPlantRecord(p) || p.field_states?.ingredients !== 'unconfirmed') return p;
  const { source, name_as_ingredient, ...composition } = p.composition;
  const { ingredients, ...field_states } = p.field_states;
  const { nutrition_exempt, ...rest } = p;
  // «Sin alérgenos» también lo puso la app: con otro nombre no se sabe
  return { ...rest, status: 'pending', composition: { ...composition, ingredients: null, contains: composition.field_sources?.contains ? composition.contains : null },
    sources: (p.sources ?? []).filter((s) => s.id !== PLANT_SOURCE), field_states };
}

const TYPED = ['ingredients', 'contains', 'may_contain', 'country_of_origin', 'storage', 'usage_instructions'];
/**
 * Al leer la bolsa de una ficha que ya existía: lo que la persona escribió en la app (o la planta reconocida por el
 * nombre) y la bolsa no dice, se conserva (23-12-2026; antes se perdía, p. ej. la preparación de una infusión). Lo que
 * la bolsa dice manda siempre. Cambia next.
 */
export function keepTyped(next, before) {
  if (!before?.composition) return next;
  const own = before.composition.field_sources ?? {};
  for (const k of TYPED) {
    if (next.composition[k] != null || before.composition[k] == null) continue;
    const source = own[k] ?? before.composition.source;
    if (source !== 'app' && !(source === PLANT_SOURCE && k !== 'contains')) continue;
    next.composition[k] = before.composition[k];
    next.composition.field_sources = { ...(next.composition.field_sources ?? {}), [k]: source };
    if (k === 'ingredients') next.composition.added = before.composition.added ?? [];
    const s = before.field_states?.[k];
    if (s) next.field_states = { ...(next.field_states ?? {}), [k]: s };
    const src = before.sources?.find((x) => x.id === source);
    if (src && !next.sources.some((x) => x.id === source)) next.sources = [...next.sources, src];
  }
  return next;
}
