// Lo que la app necesita saber de cada producto: orden, si tiene algo por revisar y los avisos para la usuaria.
import { estado, tienda } from './datos/almacen.js';
import { buildLabelData } from '../../src/label-data.js';
import { appLabelData, labelParts } from '../../src/app-label.js';
import { tableExemption } from '../../src/label-data.js';
import { isPlantRecord } from '../../src/working-record.js';
import { esDeInternet, codigoBase } from './buscar.js';

// Avisos que no piden nada a la usuaria (criterio con las pymes): se ven en su lugar, sin la marca «Por revisar»
const SIN_MARCA = new Set(['missing_ring_color', 'missing_barcode', 'reference_data', 'fiber_omitted', 'assumed_zero', 'seal_removed', 'inactive']);

let cache = { version: -1, datos: new Map() };
/** Datos de la etiqueta con su primera presentación (con caché mientras no cambie nada). */
export function datosBase(id) {
  if (cache.version !== estado.version) cache = { version: estado.version, datos: new Map() };
  if (!cache.datos.has(id)) {
    let d;
    try { d = buildLabelData(tienda(), { productId: id }); } catch (e) { d = { error: String(e.message ?? e), alerts: [] }; }
    cache.datos.set(id, d);
  }
  return cache.datos.get(id);
}

// Avisos de dato faltante que en realidad son un dato leído sin confirmar (se muestran como «Por confirmar» o «Dudoso»)
const CAMPO_AVISO = { missing_contains: 'contains', missing_may_contain: 'may_contain', missing_origin: 'country_of_origin',
  missing_ingredients: 'ingredients', missing_serving: 'serving', missing_preparation: 'usage_instructions' };
const campoDe = (a) => (a.code.startsWith('missing_nutrient') ? a.params?.key : codigoBase(a.code) === 'seal_unknown' ? a.params?.nutrient : CAMPO_AVISO[a.code]);

/** ¿Es un aviso por un texto de la etiqueta que la norma no permite («sin azúcar añadida», salud o dosis…)? */
export const esDeTexto = (a) => a.code.startsWith('claim_');
// Dónde se cambia ese texto: la descripción del frente sale del nombre
const lugarDelTexto = (a) => (a.fields[0] === 'description' ? 'product_name' : a.fields[0]);

/**
 * Avisos que piden revisar algo (no confirmados), sin los de datos leídos que se muestran por su estado. Primero, los de
 * un texto que la norma no permite (24-12-2026; antes el del origen que falta los tapaba), uno por lugar.
 */
export function avisos(id) {
  const d = datosBase(id);
  if (d.error) return [{ code: 'error', message: d.error }];
  const p = estado.products.get(id);
  const st = p?.field_states ?? {};
  const lista = (d.alerts ?? []).filter((a) => !a.confirmed && !SIN_MARCA.has(codigoBase(a.code)) && (a.print === 'ask' || a.print === 'review' || d.incomplete)
    && !(st[campoDe(a)] && st[campoDe(a)] !== 'confirmed'));
  // Con «Destacado: No va», ese texto no sale en la etiqueta
  const textos = lista.filter((a) => esDeTexto(a) && (labelParts(p).highlight || a.fields[0] !== 'highlight'));
  return [...textos.filter((a, i) => textos.findIndex((b) => lugarDelTexto(b) === lugarDelTexto(a)) === i), ...lista.filter((a) => !esDeTexto(a))];
}
/** Los de un texto que la norma no permite: también salen al imprimir. */
export const avisosTexto = (id) => avisos(id).filter(esDeTexto);

/** Datos leídos sin confirmar: { dudosos: [clave], porConfirmar: [clave] }. */
export function estadosPendientes(id) {
  const st = estado.products.get(id)?.field_states ?? {};
  const e = Object.entries(st);
  return { dudosos: e.filter(([, s]) => s === 'doubtful').map(([k]) => k), porConfirmar: e.filter(([, s]) => s === 'unconfirmed').map(([k]) => k) };
}
const pendiente = (id) => { const e = estadosPendientes(id); return avisos(id).length + e.dudosos.length + e.porConfirmar.length; };

const orden = (a, b) => a.product_name.localeCompare(b.product_name, 'es');
/** Productos que se venden (con etiqueta), en orden alfabético. */
export const vendibles = () => [...estado.products.values()].filter((p) => p.status !== 'inactive' && p.status !== 'pending' && p.type !== 'management_only').sort(orden);
/** Los que todavía no tienen sus datos (solo nombre, color y presentación; 18-11-2026). */
export const porCompletar = () => [...estado.products.values()].filter((p) => p.status === 'pending').sort(orden);
/** Los que no se venden solos (componentes). */
export const componentes = () => [...estado.products.values()].filter((p) => p.status === 'inactive').sort(orden);
export const porRevisar = () => vendibles().filter((p) => pendiente(p.id) > 0);
export const tienePendientes = (id) => pendiente(id) > 0;

/** Tiene la tabla de internet (14-12-2026): marca «Por revisar» que no se cuenta como urgente. */
export const deInternet = (id) => esDeInternet(estado.products.get(id));

/**
 * Productos de las listas de Imprimir y Productos (14-12-2026): todos en orden alfabético (con datos, de internet y
 * sin datos), y aparte los que no se venden solos, que van al final.
 */
export const listaProductos = () => [...estado.products.values()]
  .filter((p) => p.type !== 'management_only' && p.status !== 'inactive').sort(orden);

/** Líneas de la etiqueta que la usuaria puede completar al imprimir: campo de la ficha → aviso si falta. */
const LINEAS = { contains: 'missing_contains', may_contain: 'missing_may_contain', country_of_origin: 'missing_origin', usage_instructions: 'missing_preparation' };
/** Las líneas que se piden de una ficha: la preparación, solo en una infusión sin otros ingredientes. */
const lineasDe = (p) => Object.keys(LINEAS).filter((c) => c !== 'usage_instructions' || tableExemption(p)?.kind === 'stimulant');
const aceptado = (p, campo) => p.confirmed_alerts?.some((a) => a.alert === LINEAS[campo] && a.decision === 'accepted');
/** «El proveedor no lo dice»: campos que la usuaria dejó sin dato a propósito (se puede cambiar; 16-12-2026). */
export function noDice(id) {
  const p = estado.products.get(id);
  return p?.type === 'simple' ? lineasDe(p).filter((c) => p.composition?.[c] == null && aceptado(p, c)) : [];
}
export const avisoDeCampo = (campo) => LINEAS[campo];

/** Líneas que no salen en la etiqueta de un producto simple: [{ campo, valor (leído sin confirmar) }]. */
function lineasSinDato(p) {
  if (p?.type !== 'simple' || p.status === 'pending') return [];
  return lineasDe(p).filter((c) => !aceptado(p, c)).map((c) => ({ campo: c, valor: p.composition?.[c] ?? null }))
    .filter(({ campo, valor }) => valor == null || ['unconfirmed', 'doubtful'].includes(p.field_states?.[campo]));
}
/** Ingredientes que usa una mezcla en este pedido: [{ id, table }]. */
function usados(p, pedido = {}) {
  return ((pedido.receta ?? p.recipe)?.components ?? []).map((c) => ({ id: pedido.variante?.[c.product] ?? c.product, table: c.table }));
}
/** Lo que falta completar para imprimir un pedido: [{ id (producto o ingrediente), lineas: [{ campo, valor }] }]. */
export function faltaCompletar(it) {
  const p = estado.products.get(it.id);
  const ids = p?.type === 'mix' ? usados(p, it).map((c) => c.id) : [it.id];
  return ids.map((id) => ({ id, lineas: lineasSinDato(estado.products.get(id)) })).filter((x) => x.lineas.length);
}
/**
 * Lo principal que pide la norma y la etiqueta de este pedido no lleva (23-12-2026, decisiones-3 (70) 4 B: la etiqueta
 * se puede imprimir siempre). null si tiene ingredientes y su tabla completa (o no la necesita). Si no:
 * { falta: ['ingredients' | 'table' | 'rows' | 'allergens' | 'may_contain' | 'origin' | 'preparation'], sellos (no se sabe
 * si lleva), accion: 'fotos' | 'receta' | 'datos', id (de qué ficha) }. Todo va en un solo aviso, también las líneas
 * que faltan (faltaCompletar), para no repetir.
 */
export function faltaNorma(it) {
  const p = estado.products.get(it.id);
  if (!p) return null;
  let d;
  try { d = appLabelData(tienda(), it.id, it); } catch { return null; }
  const falta = [];
  if (!d.ingredients) falta.push('ingredients');
  if (!d.nutrition) { if (!d.tableExemption?.applies) falta.push('table'); }
  else if (!d.nutrition.serving || d.nutrition.rows.some((r) => r.per100g == null)) falta.push('rows');
  if (!falta.length) return null;
  const mezcla = p.type === 'mix';
  const fichas = (mezcla ? usados(p, it).map((c) => c.id) : [it.id]).map((id) => tienda().products.get(id));
  const sin = (campo) => !fichas.length || fichas.some((x) => x?.composition?.[campo] == null && !(x && aceptado(x, campo)));
  if (sin('contains')) falta.push('allergens'); else if (sin('may_contain')) falta.push('may_contain');
  if (sin('country_of_origin')) falta.push('origin');
  if (!mezcla && lineasDe(p).includes('usage_instructions') && sin('usage_instructions')) falta.push('preparation');
  // Qué abrir: la receta de una mezcla que no la tiene, o que lleva un producto que ya no está; la ficha que no tiene datos
  // (fotos) o la que tiene algo suelto
  if (mezcla && (!fichas.length || fichas.includes(undefined))) return { falta, sellos: true, accion: 'receta', id: it.id };
  const mala = fichas.find((x) => x.status === 'pending') ?? fichas.find((x) => !x.composition?.ingredients || !Object.keys(x.nutrition?.per_100g ?? {}).length) ?? fichas[0];
  return { falta, sellos: Boolean(d.seals.unknown), accion: mala?.status === 'pending' ? 'fotos' : 'datos', id: mala?.id ?? it.id };
}
/** ¿La etiqueta de este pedido lleva una tabla de internet (la del producto o la de un ingrediente)? */
export function conInternet(it) {
  const p = estado.products.get(it.id);
  return p?.type === 'mix' ? usados(p, it).some((c) => c.table === 'reference' || esDeInternet(estado.products.get(c.id))) : esDeInternet(p);
}

/**
 * Producto al que conviene sacarle fotos de la bolsa para dejar los datos de internet de un pedido (18-12-2026): el
 * mismo producto o, en una mezcla, el primer ingrediente con datos de internet. null si la tabla de internet se eligió
 * a propósito en la receta (el ingrediente ya tiene la del proveedor).
 */
export function fotosParaInternet(it) {
  const p = estado.products.get(it.id);
  if (p?.type !== 'mix') return esDeInternet(p) ? it.id : null;
  return usados(p, it).find((c) => esDeInternet(estado.products.get(c.id)))?.id ?? null;
}

/** ¿Sus ingredientes son los que puso la app por el nombre de la planta y todavía no se confirman? */
export const dePlanta = (p) => isPlantRecord(p) && p.field_states?.ingredients === 'unconfirmed' && Object.values(p.field_states).filter((s) => s !== 'confirmed').length === 1;

/** Grupo de un producto para el resumen y los filtros: 'sin' datos, 'int'ernet, por 'conf'irmar u 'ok'. */
export function grupoDe(p) {
  if (p.status === 'pending') return 'sin';
  if (esDeInternet(p)) return 'int';
  return pendiente(p.id) > 0 ? 'conf' : 'ok';
}

/**
 * Qué mostrar en la tarjeta de «Revisar» de un producto: [{ texto, accion, ruta }], lo más importante primero (un texto
 * que la norma no permite, sin datos, datos de internet y el primer dato por confirmar). Vacío: nada que revisar.
 */
export function porRevisarDe(id) {
  const p = estado.products.get(id);
  if (!p) return [];
  const fotos = `/productos/${id}/fotos/nuevas`;
  const internet = `/productos/${id}/internet`;
  const out = avisosTexto(id).map((aviso) => ({ tipo: 'texto', id, aviso }));
  if (p.status === 'pending') {
    if (p.type === 'mix') return [...out, { tipo: 'sinDatos', mezcla: true, ruta: `/productos/${id}/receta` }];
    return [...out, estado.pedidos.has(id) ? { tipo: 'pedido', ruta: fotos } : { tipo: 'sinDatos', ruta: fotos, ...(p.nutrition_exempt ? {} : { internet }) }];
  }
  if (esDeInternet(p)) out.push({ tipo: 'internet', ruta: fotos });
  const e = estadosPendientes(id);
  // Una hierba, infusión o especia que la app reconoció por su nombre: los ingredientes esperan un vistazo (23-12-2026)
  if (dePlanta(p)) out.push({ tipo: 'planta', texto: p.composition.ingredients, ruta: `/productos/${id}/datos` });
  else if (e.dudosos.length || e.porConfirmar.length) out.push({ tipo: 'leidos', dudosos: e.dudosos.length, porConfirmar: e.porConfirmar.length, ruta: `/productos/${id}/datos` });
  else {
    const a = avisos(id).find((x) => !esDeTexto(x));
    const comp = a?.params?.component;   // en una mezcla, el dato se completa en el ingrediente
    if (a) out.push({ tipo: 'aviso', aviso: a, ruta: `/productos/${estado.products.has(comp) ? comp : id}/datos`,
      ...(codigoBase(a.code) === 'missing_nutrient' && p.type === 'simple' ? { internet } : {}) });
  }
  for (const campo of noDice(id)) out.push({ tipo: 'noDice', campo, ruta: `/productos/${id}/editar/${campo}` });
  return out;
}

/** Cuántos hay en cada grupo (resumen y filtros de Productos). */
export function resumenRevisar() {
  const n = { conf: 0, int: 0, sin: 0, ok: 0 };
  for (const p of listaProductos()) n[grupoDe(p)]++;
  return n;
}
