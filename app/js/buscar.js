// Funciones sin estado de las listas de productos (14-12-2026): buscar por nombre y reconocer los productos con
// «datos de internet». Sin dependencias, para probarlas con node --test.

/** Texto sin tildes ni mayúsculas y con los espacios juntos («Chía » → «chia»). */
export const sinTildes = (x) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/** Productos cuyo nombre contiene lo buscado (en cualquier parte, sin tildes ni mayúsculas). Búsqueda vacía: todos. */
export function filtrarPorNombre(productos, busqueda) {
  const q = sinTildes(busqueda);
  if (!q) return productos;
  return productos.filter((p) => sinTildes(p.product_name).includes(q));
}

/**
 * Datos de internet (14-12-2026): la tabla nutricional viene de una tabla de referencia o de otra marca (fuente de
 * nivel 3 o 4), no del proveedor. Se reconoce por la fuente de la energía, que llevan todas las tablas. Al leer las
 * fotos de la bolsa, la ficha toma las fuentes del proveedor y deja de serlo.
 */
export function esDeInternet(p) {
  if (!p || p.type !== 'simple' || p.status === 'pending') return false;
  const id = p.nutrition?.per_100g?.energy_kcal?.source;
  const fuente = (p.sources ?? []).find((s) => s.id === id);
  return Boolean(fuente && fuente.level >= 3);
}

/** Código de un aviso sin su detalle ni el ingrediente («pasas/reference_data:f1» → «reference_data»). */
export const codigoBase = (code) => String(code).split('/').pop().split(':')[0];

/** Cantidades de una receta en porcentaje (2 decimales; suman 100 justo). gramos: [número]. */
export function aPorcentaje(gramos) {
  const total = gramos.reduce((s, g) => s + g, 0);
  if (!(total > 0)) return gramos.map(() => 0);
  const p = gramos.map((g) => Math.round((g / total) * 10000));
  p[p.indexOf(Math.max(...p))] += 10000 - p.reduce((s, x) => s + x, 0);   // el redondeo va al más grande
  return p.map((x) => x / 100);
}
