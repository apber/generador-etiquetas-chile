// Llamadas al servidor (Cloudflare Worker; en local, el servidor de desarrollo). Va con la sesión de Microsoft para que
// el servidor atienda solo a las cuentas permitidas.
import { ENTORNO } from './config.js';
import { tokenParaServidor } from './datos/sesion.js';

export class ErrorServidor extends Error {
  constructor(code, message, status, info = {}) { super(message); this.code = code; this.status = status; this.info = info; }
}

const base = () => {
  if (ENTORNO.api == null) throw new ErrorServidor('sin_servidor', 'Esta versión de prueba no tiene servidor.');
  return ENTORNO.api;
};

const ESPERA_MAX = 90_000;   // una etiqueta tarda ≈ 8 s; más de esto, el servidor no va a responder
const ESPERA_ARCHIVO = 5 * 60_000;   // un logo de varios MB con mala señal

async function cabeceras(tipo = 'application/json') {
  const h = { 'Content-Type': tipo };
  const t = await tokenParaServidor();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

/** cuerpo: un objeto (va en JSON) o un Blob (va tal cual). */
async function pedir(ruta, cuerpo, { signal } = {}) {
  const esBlob = cuerpo instanceof Blob;
  if (!navigator.onLine) throw new ErrorServidor('sin_conexion', 'Sin conexión a internet.');
  let r;
  try {
    r = await fetch(`${base()}${ruta}`, { method: 'POST', headers: await cabeceras(esBlob ? cuerpo.type : undefined), body: esBlob ? cuerpo : JSON.stringify(cuerpo),
      signal: signal ?? AbortSignal.timeout(ESPERA_MAX) });
  } catch (e) {
    if (e.name === 'AbortError' || e instanceof ErrorServidor) throw e;
    if (e.name === 'TimeoutError') throw new ErrorServidor('servidor', 'El servidor no respondió a tiempo.');
    throw new ErrorServidor('sin_conexion', 'No se pudo conectar con el servidor.');
  }
  if (r.ok) return r;
  // El servidor dice por qué (code) y el detalle técnico: se conservan para mostrarlos y para revisarlos
  const info = await r.json().catch(() => ({}));
  const detalle = `El servidor respondió ${r.status}${info.detalle ? `: ${info.detalle}` : info.error ? `: ${typeof info.error === 'string' ? info.error : ''}` : ''}`;
  if (r.status === 401 || r.status === 403) throw new ErrorServidor('sin_permiso', detalle, r.status, info);
  if (info.code === 'espera') throw new ErrorServidor('espera', detalle, r.status, info);
  if (r.status === 429) throw new ErrorServidor('limite', detalle, r.status, info);
  throw new ErrorServidor('servidor', detalle, r.status, info);
}

const deBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

export const api = {
  /** PDF de una etiqueta: { pdf (ArrayBuffer), html, result }. */
  async etiqueta(cuerpo) {
    const j = await (await pedir('/api/etiqueta', cuerpo)).json();
    return { pdf: deBase64(j.pdf), html: j.html, result: j.result };
  },
  /** Datos de internet de un alimento por su nombre: { status, food?, detail? } (src/reference/search.js). */
  async referencia(nombre) { return (await pedir('/api/referencia', { nombre })).json(); },
  /** «Pedir que lo completen» (18-12-2026): anotar, ver y dar por resuelto un pedido en el servidor (Cloudflare KV). */
  async pedido(accion, cuerpo = {}) { return (await pedir(`/api/pedidos/${accion}`, cuerpo)).json(); },
  /** Envíos de la app dev a la de la empresa (24-12-2026; worker/envios.js, app/js/envios.js): estado, quitar y resumen. */
  async envios(accion, cuerpo = {}) { return (await pedir(`/api/envios/${accion}`, cuerpo)).json(); },
  /** Deja un archivo (Blob) en camino. datos: { ruta, nombre, base }. Devuelve cómo quedó. */
  async enviar(datos, archivo) {
    return (await (await pedir(`/api/envios/enviar?${new URLSearchParams(datos)}`, archivo, { signal: AbortSignal.timeout(ESPERA_ARCHIVO) })).json()).envio;
  },
  /** El contenido (Blob) de un archivo en camino. */
  async bajarEnvio(ruta) { return (await pedir('/api/envios/bajar', { ruta }, { signal: AbortSignal.timeout(ESPERA_ARCHIVO) })).blob(); },
  /** fetch para src/reading/gemini.js: la misma llamada a Gemini, pero por el servidor (que tiene la clave). */
  geminiFetch: async (url, init) => {
    const u = new URL(url);
    const ruta = u.pathname.replace(/^\/v1beta\//, '');
    // La clave la pone el servidor: la cabecera de clave no sale del dispositivo
    const { 'x-goog-api-key': _, ...resto } = init?.headers ?? {};
    return fetch(`${base()}/api/gemini/${ruta}`, { ...init, headers: { ...resto, ...(await cabeceras()) } });
  },
};
