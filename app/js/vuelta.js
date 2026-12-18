// «Volver a imprimir» (16-12-2026): si se llegó a un producto desde Imprimir (por un aviso), sus pantallas ofrecen «Ir a
// imprimir» en vez de dejar a la persona en Productos.
import { html, Btn, Ico, ir } from './ui.js';
import { T } from '../textos.js';
import { estado } from './datos/almacen.js';

let desdeImprimir = false;
// Desplazamiento de cada pantalla al dejarla, y la última de Imprimir desde la que se fue a otra sección (18-12-2026)
const desplazamiento = new Map();
let ultimaDeImprimir = null;
/** Se llama con cada dirección nueva: r la nueva; antes, la que se deja, con su desplazamiento y. */
export function anotarRuta(r, antes = null, y = 0) {
  if (antes != null) {
    desplazamiento.set(antes, y);
    if (antes.startsWith('/imprimir') && !r.startsWith('/imprimir')) ultimaDeImprimir = antes;
  }
  if (r.startsWith('/imprimir')) desdeImprimir = true;
  else if (['/productos', '/ajustes', '/codigos', '/colores', '/nuevo'].includes(r)) { desdeImprimir = false; ultimaDeImprimir = null; }
}
export const vieneDeImprimir = () => desdeImprimir;
/** Desplazamiento con que se dejó una pantalla (para volver a ella como estaba). */
export const desplazamientoDe = (r) => desplazamiento.get(r) ?? 0;

/**
 * Botón fijo «Ir a imprimir»: vuelve a la pantalla de Imprimir desde la que se vino (la lista o Revisar), en la misma
 * posición, con la búsqueda, el filtro y las cantidades como estaban (18-12-2026). Si no se sabe, a Revisar si hay
 * etiquetas elegidas y si no, a la lista.
 */
export function IrAImprimir() {
  const hay = Object.entries(estado.seleccion).some(([id, s]) => s.n > 0 && estado.products.has(id));
  const destino = ultimaDeImprimir && !(ultimaDeImprimir.startsWith('/imprimir/revisar') && !hay) ? ultimaDeImprimir
    : hay ? '/imprimir/revisar' : '/imprimir';
  return html`<${Btn} onClick=${() => ir(destino, { comoEstaba: true })}><span class="fila-ico"><${Ico} n="imp" />${T.ficha.irAImprimir}</span><//>`;
}
