// Productos y logos que van de la app dev a la de la empresa (24-12-2026): la app dev los deja en Cloudflare KV (el mismo
// espacio de los pedidos, enlace PEDIDOS) y la de producción los recoge sola al abrirse, los guarda en su carpeta de OneDrive
// y los saca de aquí. Así nadie copia archivos a mano ni entra a la cuenta de otra persona. Sin el enlace no hay envíos.
//   envio:<ruta>   un archivo en camino; en los metadatos, su nombre, la fecha y cómo estaba allá al mandarlo (base)
//   resumen        lo que hay allá: lo publica la app de producción, para que la app dev sepa qué falta

import { clavesDe, PedidoMalo } from './pedidos.js';

const PREFIJO = 'envio:';
/** Lo único que se puede mandar: la ficha de un producto o un logo para bajar. */
const RUTAS = /^(products\/[a-z0-9]+(-[a-z0-9]+)*\.json|marca\/descargas\/[^/\\]{1,100}\.(png|jpe?g|svg|webp))$/i;
const MAX_BYTES = 25 * 1024 * 1024;   // lo más grande que admite KV
const TIPOS = { json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp' };

function claveDe(ruta) {
  if (!RUTAS.test(ruta ?? '')) throw new PedidoMalo('Ese archivo no se puede mandar');
  return PREFIJO + ruta;
}

/** Deja un archivo en camino. */
async function enviar(kv, { ruta, nombre, base }, contenido) {
  const clave = claveDe(ruta);
  if (!contenido.byteLength || contenido.byteLength > MAX_BYTES) throw new PedidoMalo('El archivo está vacío o pesa más de 25 MB');
  const envio = { nombre: String(nombre || ruta).slice(0, 120), fecha: new Date().toISOString(), ...(base ? { base: String(base).slice(0, 200) } : {}) };
  await kv.put(clave, contenido, { metadata: envio });
  return { disponible: true, envio: { ruta, ...envio } };
}

/** Lo que está en camino y lo que hay allá (null si la app de producción todavía no lo publica). */
async function estado(kv) {
  const envios = (await clavesDe(kv, PREFIJO)).map((k) => ({ ...k.metadata, ruta: k.name.slice(PREFIJO.length) }));
  return { disponible: true, envios, resumen: await kv.get('resumen', 'json') };
}

/** El contenido de un archivo en camino (null si ya no está). */
async function bajar(kv, { ruta }) {
  const contenido = await kv.get(claveDe(ruta), 'arrayBuffer');
  return contenido && { contenido, tipo: TIPOS[ruta.split('.').pop().toLowerCase()] };
}

async function quitar(kv, { rutas = [] }) {
  for (const clave of rutas.map(claveDe)) await kv.delete(clave);
  return { disponible: true };
}

/** La app de producción publica lo que tiene. abierta: el nombre de quien la usa. */
async function publicar(kv, { productos = {}, logos = {} }, abierta) {
  await kv.put('resumen', JSON.stringify({ fecha: new Date().toISOString(), abierta, productos, logos }));
  return { disponible: true };
}

function leerJson(cuerpo) {
  try { return JSON.parse(new TextDecoder().decode(cuerpo)); } catch { return {}; }
}

/**
 * Atiende /api/envios/<accion> (en Cloudflare y en el servidor local). consulta: URLSearchParams; cuerpo: ArrayBuffer;
 * abierta: el nombre de la cuenta. Devuelve el objeto para responder en JSON, { contenido, tipo } o null si no existe.
 */
export async function atenderEnvio(kv, accion, { consulta, cuerpo, abierta = null }) {
  if (!kv) return { disponible: false, envios: [], resumen: null };
  if (accion === 'enviar') return enviar(kv, Object.fromEntries(consulta), cuerpo);
  if (accion === 'estado') return estado(kv);
  if (accion === 'bajar') return bajar(kv, leerJson(cuerpo));
  if (accion === 'quitar') return quitar(kv, leerJson(cuerpo));
  if (accion === 'resumen') return publicar(kv, leerJson(cuerpo), abierta);
  return null;
}
