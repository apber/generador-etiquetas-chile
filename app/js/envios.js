// Envíos de la app dev a la de la empresa (24-12-2026): productos y logos que llegan solos, sin copiar archivos a mano ni
// entrar a otra cuenta de OneDrive. La app dev los deja en el servidor (pantallas/enviar.js, worker/envios.js) y la de
// producción los recoge al abrirse, al volver a ella y cada 5 minutos, los guarda en su carpeta y publica lo que tiene, para
// que la app dev sepa qué falta allá. Un producto se guarda solo si allá sigue como lo vio quien lo mandó, y conserva los
// pesos, los códigos, el color del aro y lo demás que decide la empresa (src/product-transfer.js).
import { T } from '../textos.js';
import { ENTORNO, conOneDrive } from './config.js';
import { api, ErrorServidor } from './api.js';
import { avisar } from './ui.js';
import { estado, cargar, escribir, leerArchivo, fichasGuardadas, guardarProducto, quitarPedido } from './datos/almacen.js';
import { sinc, sincronizar } from './datos/onedrive.js';
import { primerLibre } from './colores.js';
import { sha256Hex } from '../../src/app-label.js';
import { fingerprint, fingerprintText, differingParts, isEmptyRecord, editedInApp, recordToSend, receiveRecord } from '../../src/product-transfer.js';

const rutaDe = (id) => `products/${id}.json`;
const idDe = (ruta) => ruta.replace(/^products\/(.+)\.json$/, '$1');
const esProducto = (ruta) => ruta.startsWith('products/');
const NUEVO = 'nuevo';   // base de un producto que allá no está

/** Lo que tiene esta copia: { productos: { id: { nombre, sinDatos, editado, huella } }, logos: { archivo: huella } }. */
async function loQueHay() {
  const productos = {}, logos = {};
  for (const p of await fichasGuardadas()) {
    productos[p.id] = { nombre: p.product_name, sinDatos: isEmptyRecord(p), editado: editedInApp(p), huella: await fingerprint(p) };
  }
  for (const n of estado.marca?.descargas ?? []) logos[n] = (await sha256Hex(await (await leerArchivo(`marca/${n}`)).arrayBuffer())).slice(0, 12);
  return { productos, logos };
}

// ---- En la app dev: qué enviar ----

/**
 * Lo que se puede enviar, comparado con lo que publicó la app de la empresa. envios: lo que está en camino; alla: { fecha,
 * abierta } o null si todavía no publica nada; filas: [{ ruta, nombre, grupo, cambios, sinDatos (aquí), editado y
 * editadoAlla (alguien escribió o leyó datos en la app), otroNombre, base }]; iguales: productos sin diferencias. grupo:
 * 'sinDatos' (allá no los tiene), 'distintos', 'nuevos' (allá no está), 'sinSaber' o 'logos'.
 */
export async function comparar() {
  await sincronizar();   // primero, lo último de esta carpeta: un logo que borraron en OneDrive no se ofrece
  const { disponible, envios, resumen: alla } = await api.envios('estado');
  if (!disponible) return { disponible };
  const aqui = await loQueHay();
  const filas = [];
  let iguales = 0;
  for (const [id, p] of Object.entries(aqui.productos)) {
    const q = alla?.productos[id];
    const cambios = q ? differingParts(p.huella, q.huella) : [];
    if (q && !cambios.length) { iguales++; continue; }
    // Lo que aquí está sin datos nunca reemplaza a uno que allá los tiene
    if ((p.sinDatos && q && !q.sinDatos) || estado.products.get(id)?.type === 'management_only') continue;
    filas.push({ ruta: rutaDe(id), nombre: p.nombre, cambios, sinDatos: p.sinDatos, editado: p.editado, editadoAlla: q?.editado,
      otroNombre: q && q.nombre !== p.nombre ? q.nombre : null,
      grupo: !alla ? 'sinSaber' : !q ? 'nuevos' : q.sinDatos ? 'sinDatos' : 'distintos', ...(alla ? { base: q ? fingerprintText(q.huella) : NUEVO } : {}) });
  }
  const logosAlla = new Set(Object.values(alla?.logos ?? {}));
  for (const [n, huella] of Object.entries(aqui.logos)) {
    if (!logosAlla.has(huella)) filas.push({ ruta: `marca/${n}`, nombre: n.split('/').pop(), grupo: 'logos', cambios: [] });
  }
  filas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { disponible, alla, envios, filas, iguales };
}

/** Las filas elegidas (Set de rutas) y los ingredientes de sus mezclas que allá no están: sin ellos no sale la etiqueta. */
export function conIngredientes(filas, elegidas) {
  const rutas = new Set(elegidas);
  const nuevos = new Set(filas.filter((f) => f.grupo === 'nuevos').map((f) => f.ruta));
  for (const r of elegidas) {
    for (const c of estado.products.get(idDe(r))?.recipe?.components ?? []) {
      for (const id of [c.product, ...(c.alternatives ?? [])]) if (nuevos.has(rutaDe(id))) rutas.add(rutaDe(id));
    }
  }
  return filas.filter((f) => rutas.has(f.ruta));
}

/** Deja una fila en camino. Devuelve el envío. */
export async function enviar({ ruta, nombre, base }) {
  const contenido = await leerArchivo(ruta);
  return api.enviar({ ruta, nombre, ...(base ? { base } : {}) },
    contenido instanceof Blob ? contenido : new Blob([JSON.stringify(recordToSend(contenido))], { type: 'application/json' }));
}
export const cancelarEnvios = (rutas) => api.envios('quitar', { rutas });

// ---- En la app de la empresa: recogerlos ----

/**
 * ¿Se guarda aquí este producto? Solo si está como lo vio quien lo mandó. Sin base (no sabía qué había aquí), solo si está
 * sin datos y se llama igual.
 */
async function sirve({ nombre, base }, propio) {
  if (base) return base === (propio ? fingerprintText(await fingerprint(propio)) : NUEVO);
  return Boolean(propio) && isEmptyRecord(propio) && propio.product_name === nombre;
}

/** Guarda un producto enviado. Devuelve su nombre si con eso ya tiene datos; si no, o si no se guardó, null. */
async function recibirProducto(envio) {
  const propio = (await leerArchivo(envio.ruta)) ?? null;
  if (!(await sirve(envio, propio))) return null;
  const texto = await (await api.bajarEnvio(envio.ruta)).text();
  let enviado;
  try { enviado = JSON.parse(texto); } catch { return null; }
  if (enviado?.id !== idDe(envio.ruta) || !enviado.product_name || !Array.isArray(enviado.presentations)) return null;
  const p = receiveRecord(propio, enviado, { products: await fichasGuardadas(), freeColor: primerLibre() });
  await guardarProducto(p);
  if (isEmptyRecord(p)) return null;   // p. ej., solo llegó que es una infusión sin tabla
  await quitarPedido(p.id);
  return p.product_name;
}

const CADA = 5 * 60_000, SI_FALLA = 2 * 60_000;
// Solo en estas pantallas: nada cambia bajo los dedos mientras se revisa, se imprime o se escribe un dato
const LISTAS = new Set(['', '#/imprimir', '#/productos', '#/ajustes']);
let proxima = 0;                             // desde cuándo se vuelve a preguntar
let publicado = { version: -1, texto: '' };   // lo último que se publicó, y de qué versión de los datos

async function recoger() {
  if (document.visibilityState !== 'visible' || Date.now() < proxima || !LISTAS.has(location.hash)) return;
  proxima = Date.now() + CADA;
  await sincronizar();   // primero, lo último de esta carpeta
  if (!estado.company) throw new Error('todavía sin datos');
  if (conOneDrive() && sinc.estado !== 'al_dia') throw new Error('carpeta sin sincronizar');
  const { disponible, envios } = await api.envios('estado');
  if (!disponible) return;
  const productos = [], listos = [];
  let logos = 0;
  for (const e of envios) {
    try {
      if (esProducto(e.ruta)) productos.push(await recibirProducto(e));
      else { await escribir(e.ruta, await api.bajarEnvio(e.ruta)); logos++; }
      listos.push(e.ruta);
    } catch (x) { if (!(x instanceof ErrorServidor)) throw x; }   // se cortó o ya no está: queda para la próxima
  }
  if (logos) await cargar();
  if (listos.length) await api.envios('quitar', { rutas: listos });
  const conDatos = productos.filter(Boolean);
  if (conDatos.length || logos) avisar(T.envios.llegaron(conDatos, logos));
  const { version } = estado;
  if (version === publicado.version) return;
  const hay = await loQueHay(), texto = JSON.stringify(hay);
  if (texto !== publicado.texto) await api.envios('resumen', hay);
  publicado = { version, texto };
}

/** Producción: recoge lo que envíen desde la app dev. Si no se pudo (sin conexión, sin servidor), lo intenta más tarde. */
export function iniciarRecogida() {
  if (ENTORNO.id !== 'produccion') return;
  const intentar = () => recoger().catch(() => { proxima = Date.now() + SI_FALLA; });
  document.addEventListener('visibilitychange', intentar);
  window.addEventListener('hashchange', intentar);
  setInterval(intentar, 60_000);   // cada minuto mira si ya toca (proxima)
  intentar();
}
