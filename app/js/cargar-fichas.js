// Cargar fichas de productos desde un .zip (25-12-2026), solo en la app dev: sin descomprimirlas ni copiarlas a mano a
// OneDrive. Antes de guardar se compara con lo que hay aquí (pantallas/cargar.js); lo guardado, la app lo sube sola.
import { tienda, leerArchivo, escribir, borrarArchivo, cargar, importar, quitarPedido } from './datos/almacen.js';
import { buildLabelData } from '../../src/label-data.js';
import { filterForLabel } from '../../src/app-label.js';
import { workingRecord } from '../../src/working-record.js';
import { readZip, withoutSystemFiles } from '../../src/zip-read.js';
import { recordsIn, loadRecord, changedParts, isEmptyRecord, editedInApp } from '../../src/product-transfer.js';

/** Por qué la app no puede usar una ficha (prueba a armar su etiqueta), o null. */
function noSirve(p) {
  if (p.type === 'management_only') return null;   // no lleva etiqueta
  try {
    const datos = tienda();
    buildLabelData({ ...datos, products: new Map([...datos.products, [p.id, filterForLabel(workingRecord(p))]]) }, { productId: p.id });
    return null;
  } catch (e) { return String(e.message ?? e); }
}

/**
 * Lo que trae un .zip: { nombre, fichas, malas: [{ nombre, motivo: 'json' | 'record' | 'repeated' | 'label', detalle }], otros
 * (cuántos archivos no son fichas) }. Error si no se puede abrir.
 */
export async function abrirZip(archivo) {
  const { records, bad, others } = recordsIn(withoutSystemFiles(await readZip(await archivo.arrayBuffer())));
  const malas = bad.map(({ name, why }) => ({ nombre: name.split('/').pop(), motivo: why }));
  const fichas = records.filter((p) => {
    const detalle = noSirve(p);
    if (detalle) malas.push({ nombre: `${p.id}.json`, motivo: 'label', detalle });
    return !detalle;
  });
  return { nombre: archivo.name, fichas, malas, otros: others };
}

/**
 * Las fichas del archivo comparadas con las de aquí. filas: [{ ruta, nombre, grupo, cambios, ficha (como queda al cargarla),
 * sinDatos (en el archivo), editado (aquí alguien escribió o leyó datos), otroNombre (el de aquí) }]; iguales: cuántas ya
 * están. grupo: 'sinDatos' (aquí no los tiene), 'distintos' o 'nuevos' (aquí no está).
 */
export async function compararFichas(fichas) {
  const filas = [];
  for (const p of fichas) {
    const ruta = `products/${p.id}.json`, propia = await leerArchivo(ruta), ficha = loadRecord(propia, p);
    if (!propia) { filas.push({ ruta, nombre: p.product_name, grupo: 'nuevos', cambios: [], ficha, sinDatos: isEmptyRecord(p) }); continue; }
    const cambios = changedParts(propia, ficha);
    if (!cambios.length) continue;
    filas.push({ ruta, nombre: p.product_name, grupo: isEmptyRecord(propia) ? 'sinDatos' : 'distintos', cambios, ficha, sinDatos: isEmptyRecord(p),
      editado: editedInApp(propia), otroNombre: propia.product_name !== p.product_name ? propia.product_name : null });
  }
  filas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { filas, iguales: fichas.length - filas.length };
}

/** Guarda las filas elegidas. Devuelve la función que deja todo como estaba. */
export async function guardarFichas(filas) {
  const antes = await Promise.all(filas.map(async ({ ruta }) => [ruta, await leerArchivo(ruta)]));
  await importar(filas.map(({ ruta, ficha }) => ({ ruta, contenido: ficha })), { pendiente: true });
  for (const { ficha } of filas) if (!isEmptyRecord(ficha)) await quitarPedido(ficha.id);
  return async () => {
    for (const [ruta, contenido] of antes) await (contenido ? escribir(ruta, contenido) : borrarArchivo(ruta));
    await cargar();
  };
}
