// «Pedir que lo completen» (18-12-2026): además del archivo pedidos/<id>.json en la carpeta de datos de la empresa, el
// servidor anota cada pedido en Cloudflare KV (enlace PEDIDOS, el mismo espacio en las dos copias), para que la app
// dev muestre «Pedidos de <marca> (N)» a quien ayuda con los datos. Producción no muestra nada. Sin el enlace no se
// anota nada y la app dev no muestra la lista (el pedido igual queda en OneDrive).
// El pedido va en los metadatos de la clave: una sola consulta (list) trae todos.

const ENTORNOS = new Set(['produccion', 'dev', 'local', 'demo']);
const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const clave = (entorno, id) => `p:${entorno}:${id}`;

export class PedidoMalo extends Error {}

/** Lo que se guarda de un pedido (solo lo necesario; los metadatos de KV admiten 1 KB). */
export function pedidoDe(b = {}) {
  const id = texto(b.id, 80);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new PedidoMalo('Producto sin identificador válido');
  const entorno = ENTORNOS.has(b.entorno) ? b.entorno : 'dev';
  const fecha = Number.isNaN(Date.parse(b.fecha)) ? new Date().toISOString() : new Date(b.fecha).toISOString();
  return { id, nombre: texto(b.nombre, 120) || id, motivo: texto(b.motivo, 200), empresa: texto(b.empresa, 80), entorno, fecha };
}

export async function anotarPedido(kv, b) {
  if (!kv) return { guardado: false, disponible: false };
  const p = pedidoDe(b);
  await kv.put(clave(p.entorno, p.id), '1', { metadata: p });
  return { guardado: true, disponible: true };
}

export async function listarPedidos(kv) {
  if (!kv) return { disponible: false, pedidos: [] };
  const pedidos = [];
  let cursor;
  do {
    const r = await kv.list({ prefix: 'p:', cursor });
    for (const k of r.keys) if (k.metadata?.id) pedidos.push({ ...k.metadata, clave: k.name });
    cursor = r.list_complete ? undefined : r.cursor;
  } while (cursor);
  pedidos.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return { disponible: true, pedidos };
}

export async function resolverPedido(kv, b = {}) {
  if (!kv) return { disponible: false };
  const p = pedidoDe(b);
  await kv.delete(clave(p.entorno, p.id));
  return { disponible: true };
}

/** Un KV en memoria con lo que usa este archivo (servidor local y pruebas). */
export class KvEnMemoria {
  constructor() { this.m = new Map(); }
  async put(k, v, { metadata } = {}) { this.m.set(k, { v, metadata }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = '' } = {}) {
    return { keys: [...this.m].filter(([k]) => k.startsWith(prefix)).map(([name, x]) => ({ name, metadata: x.metadata })), list_complete: true };
  }
}
