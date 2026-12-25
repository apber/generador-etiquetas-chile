// Lista con casillas para elegir productos, por grupos: la usan «Cargar fichas» y «Enviar a producción» (solo en la app dev).
import { html, Btn, Ico } from './ui.js';
import { T } from '../textos.js';

/** «Cambia: tabla nutricional · nombre.», con las partes de una ficha que cambian (src/product-transfer.js); null si no hay. */
export function queCambia(cambios) {
  // El nombre va aparte, y la fuente de los datos cambia casi siempre junto con ellos: se dice solo si no hay nada más
  const datos = cambios.filter((c) => c !== 'name');
  const partes = datos.length > 1 ? datos.filter((c) => c !== 'other') : datos;
  return partes.length ? T.casillas.cambia(partes.map((c) => T.casillas.parte[c])) : null;
}

/**
 * Un grupo. filas: [{ ruta, nombre, detalles: [texto], ojo: [texto que conviene leer antes de marcarla] }]; elegidas: Set de
 * rutas. van: las rutas que van aunque no se elijan (se ven marcadas y fijas, con porQueVa).
 */
export function GrupoCasillas({ titulo, filas, elegidas, van = elegidas, porQueVa, onElegir }) {
  if (!filas.length) return null;
  const todas = filas.every((f) => elegidas.has(f.ruta));
  const poner = (rutas, si) => { const s = new Set(elegidas); for (const r of rutas) if (si) s.add(r); else s.delete(r); onElegir(s); };
  return html`<section class="grupo"><div class="elegidas"><h2>${titulo} (${filas.length})</h2>
      ${filas.length > 1 && html`<${Btn} tipo="texto" onClick=${() => poner(filas.map((f) => f.ruta), !todas)}>${todas ? T.casillas.desmarcar : T.casillas.marcar}<//>`}</div>
    <div class="tarjeta lista">${filas.map((f) => {
      const fija = van.has(f.ruta) && !elegidas.has(f.ruta);
      return html`<label class="opcion" key=${f.ruta}><input type="checkbox" checked=${van.has(f.ruta)} disabled=${fija} onChange=${(e) => poner([f.ruta], e.target.checked)} />
        <span class="tx"><span class="n">${f.nombre}</span>${[...f.detalles, fija && porQueVa].filter(Boolean).map((d) => html`<span class="d">${d}</span>`)}
          ${f.ojo.map((x) => html`<span class="d ojo"><${Ico} n="excl" />${x}</span>`)}</span></label>`;
    })}</div></section>`;
}
