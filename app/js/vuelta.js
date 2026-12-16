// «Volver a imprimir» (16-12-2026): si se llegó a un producto desde Imprimir (por un aviso), sus pantallas ofrecen «Ir a
// imprimir» en vez de dejar a la persona en Productos.
import { html, Btn, Ico, ir } from './ui.js';
import { T } from '../textos.js';
import { estado } from './datos/almacen.js';

let desdeImprimir = false;
/** Se llama con cada dirección nueva. */
export function anotarRuta(r) {
  if (r.startsWith('/imprimir')) desdeImprimir = true;
  else if (['/productos', '/ajustes', '/codigos', '/colores', '/nuevo'].includes(r)) desdeImprimir = false;
}
export const vieneDeImprimir = () => desdeImprimir;

/** Botón fijo «Ir a imprimir»: a Revisar si ya hay etiquetas elegidas; si no, a la lista. */
export function IrAImprimir() {
  const hay = Object.entries(estado.seleccion).some(([id, s]) => s.n > 0 && estado.products.has(id));
  return html`<${Btn} onClick=${() => ir(hay ? '/imprimir/revisar' : '/imprimir')}><span class="fila-ico"><${Ico} n="imp" />${T.ficha.irAImprimir}</span><//>`;
}
