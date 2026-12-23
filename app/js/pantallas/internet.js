// «Rellenar con datos de internet» (16-12-2026): primero la biblioteca de alimentos revisados (la de la empresa y la de
// la app, sin internet); si no está, el servidor busca en USDA y lo compara con otras tablas. Sin datos confiables no se
// rellena nada: fotos de la bolsa o «Pedir que lo completen».
import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Cab, Btn, Info, Nota, Detalle, Ico, ir, avisar } from '../ui.js';
import { Pantalla } from '../marco.js';
import { estado, useAlmacen, guardarProducto, pedirDatos, quitarPedido } from '../datos/almacen.js';
import { api } from '../api.js';
import { NoEsta } from './productos.js';
import { nombreAlergenos } from './datos.js';
import { vieneDeImprimir, IrAImprimir } from '../vuelta.js';
import { findFood } from '../../../src/reference/library.js';
import { findPlant } from '../../../src/reference/plants.js';
import { fillRecord, fillMissing, usualMayContain } from '../../../src/reference/record.js';
import { workingRecord } from '../../../src/working-record.js';
import { NUTRIENTS } from '../../../src/nutrients.js';
import { NUTRIENT_LABELS } from '../../../src/i18n/es.js';

let biblioteca = null;
/** El alimento revisado con ese nombre (biblioteca de la empresa o de la app), o null. */
export async function enBiblioteca(nombre) {
  biblioteca ??= fetch(new URL('../../../data/reference-foods.json', import.meta.url)).then((r) => r.json()).then((j) => j.foods).catch(() => { biblioteca = null; return []; });
  return findFood(nombre, estado.alimentos, await biblioteca);
}
async function buscar(nombre) {
  // Una hierba, infusión o especia conocida (23-12-2026): no hay tabla que buscar, la norma no la pide
  const planta = findPlant(nombre);
  if (planta) return { status: 'plant', plant: planta };
  const food = await enBiblioteca(nombre);
  return food ? { status: 'found', food } : api.referencia(nombre);
}
const hoy = () => new Date().toISOString().slice(0, 10);
const num = (v) => String(v).replace('.', ',');
const MOSTRAR = new Set(NUTRIENTS.filter((n) => n.group === 'mandatory').map((n) => n.key));

export function Internet({ id }) {
  useAlmacen();
  const p = estado.products.get(id);
  const [r, setR] = useState(null);   // null: buscando
  const [vuelta, setVuelta] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    let vivo = true;
    setR(null);
    if (p) buscar(p.product_name).catch((e) => ({ status: e.code === 'sin_conexion' ? 'offline' : 'unavailable', detail: String(e.message ?? e) })).then((x) => vivo && setR(x));
    return () => { vivo = false; };
  }, [id, vuelta]);
  if (!p || p.type !== 'simple') return html`<${NoEsta} />`;
  const marco = (hijos, fijo = null) => html`<${Pantalla} sec="productos" titulo=${T.internet.titulo} fijo=${fijo}
    cab=${html`<${Cab} volver=${`/productos/${id}`} etiquetaVolver="Volver al producto" donde=${p.product_name} />`}>${hijos}<//>`;
  if (!r) return marco(html`<div class="centro pila"><span class="girando" aria-hidden="true"></span><p class="espera-tx">${T.nuevo.todavia}</p><p role="status">${T.internet.buscando}</p></div>`);

  if (r.status === 'plant') {
    const c = p.composition ?? {};
    const faltan = c.ingredients == null;
    if (p.nutrition_exempt && !faltan) return marco(html`<p>${T.internet.planta(r.plant)}</p>`, vieneDeImprimir() && html`<${IrAImprimir} />`);
    const usar = async () => {
      if (ocupado) return;
      setOcupado(true);
      const antes = structuredClone(p);
      const plantilla = workingRecord({ ...p, status: 'pending' });   // solo llena lo que falta
      await guardarProducto(faltan ? plantilla : { ...p, nutrition_exempt: p.nutrition_exempt ?? r.plant.kind });
      await quitarPedido(id);
      avisar(T.internet.plantaLista, () => guardarProducto(antes));
      ir(`/productos/${id}`, { reemplazar: true });
    };
    return marco(html`<p>${T.internet.planta(r.plant)}</p>
      ${faltan && html`<div class="tarjeta datos-internet"><div class="dato largo"><span>${T.datos.ingredientes}</span><span class="v">${r.plant.ingredients}</span></div></div>`}
      <${Info}>${T.datos.exentaNota}<//>`,
    html`<${Btn} deshabilitado=${ocupado} onClick=${usar}>${faltan ? T.internet.usar : T.internet.sinTabla}<//>`);
  }

  if (r.status === 'found') {
    const nueva = p.status === 'pending';
    const falta = nueva ? null : fillMissing(p, r.food, { date: hoy() });
    if (falta && !falta.filled.length) return marco(html`<p>${T.internet.completo}</p>`, vieneDeImprimir() && html`<${IrAImprimir} />`);
    const filas = NUTRIENTS.filter((n) => (nueva ? MOSTRAR.has(n.key) : falta.filled.includes(n.key)));
    const usar = async () => {
      if (ocupado) return;
      setOcupado(true);
      const antes = structuredClone(p);
      await guardarProducto(nueva ? fillRecord(p, r.food, { date: hoy(), usual: usualMayContain(estado.products.values(), estado.catalog) }) : falta.record);
      await quitarPedido(id);
      avisar(T.internet.listo(p.product_name), () => guardarProducto(antes));
      ir(`/productos/${id}`, { reemplazar: true });
    };
    return marco(html`
      <p>${nueva ? T.internet.hallado(r.food.name) : T.internet.faltaba}</p>
      <div class="tarjeta datos-internet">
        ${nueva && html`<div class="dato largo"><span>${T.datos.ingredientes}</span><span class="v">${r.food.ingredients.replace(/[{}]/g, '')}</span></div>
          <div class="dato largo"><span>${T.datos.contiene}</span><span class="v">${nombreAlergenos(r.food.contains) || 'Nada'}</span></div>`}
        ${filas.length > 0 && html`<h2>${T.internet.por100}</h2>`}
        ${filas.map((n) => html`<div class="dato" key=${n.key}><span>${NUTRIENT_LABELS[n.key]}</span><span class="v">${num(r.food.per_100g[n.key])}</span></div>`)}</div>
      <p class="chico">${T.datos.fuente}: ${r.food.source.from}</p>
      <${Info}>${T.internet.tipicos}<//>`,
    html`<${Btn} deshabilitado=${ocupado} onClick=${usar}>${nueva ? T.internet.usar : T.internet.completar}<//>`);
  }

  const sinRed = r.status === 'offline';
  const pedido = estado.pedidos.has(id);
  const reintentar = sinRed || r.status === 'unavailable';
  return marco(html`
    <${Nota} accion=${reintentar && T.comun.reintentar} onAccion=${() => setVuelta(vuelta + 1)}>${sinRed ? T.internet.sinConexion : reintentar ? T.internet.noResponde : T.internet.nada(p.product_name)}<//>
    ${r.detail && !sinRed && html`<${Detalle}>${r.detail}<//>`}
    ${pedido ? html`<div class="info" role="status"><${Ico} n="check" /><p>${T.internet.pedido}</p></div>`
      : html`<${Btn} tipo="secundario" onClick=${() => pedirDatos(p, p.status === 'pending' ? 'sin datos' : 'faltan filas de la tabla')}>${T.internet.pedir}<//>`}`,
  html`<${Btn} onClick=${() => ir(`/productos/${id}/fotos/nuevas`)}><span class="fila-ico"><${Ico} n="camara" />${T.ficha.sacarFotos}</span><//>`);
}
