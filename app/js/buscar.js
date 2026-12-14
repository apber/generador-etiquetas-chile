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
