// Lista de productos de Imprimir y de Productos (14-12-2026, decisiones-3 (64) puntos 6 a 9): buscador siempre
// visible, todos los productos en una sola lista alfabética con ⚠ «Revisar» en la fila (despliega una tarjeta con lo
// que falta y una acción) y, al final y sin plegar, los que no se venden solos. En Productos, además, una línea de
// resumen que se puede tocar para ver solo los que tienen algo por revisar.
import { html, useRef, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Btn, Ico, ir } from '../ui.js';
import { listaProductos, componentes, porRevisarDe, resumenRevisar } from '../productos-info.js';
import { filtrarPorNombre } from '../buscar.js';
import { textoAviso } from '../avisos.js';

// La búsqueda y el filtro de cada sección se conservan al ir a un producto y volver (no se guardan)
const memoria = { imprimir: { q: '', solo: false }, productos: { q: '', solo: false } };

/** Texto y acción de cada cosa por revisar (productos-info.js → porRevisarDe). */
function textoRevisar(it) {
  const L = T.lista;
  if (it.tipo === 'internet') return { texto: L.internet, accion: L.sacarFotos };
  if (it.tipo === 'sinDatos') return it.mezcla ? { texto: L.sinDatosMezcla, accion: L.verProducto } : { texto: L.sinDatos, accion: L.sacarFotos };
  if (it.tipo === 'leidos') return { texto: T.avisos.leidos(it.dudosos, it.porConfirmar), accion: L.verDatos };
  return textoAviso(it.aviso);
}

/** Tarjeta que se despliega bajo la fila con lo que falta, cada cosa con su acción. */
function TarjetaRevisar({ id, items }) {
  return html`<div class="rev-tarjeta" id=${id}>${items.map((it, i) => {
    const t = textoRevisar(it);
    return html`<div class="rev-item" key=${i}><p>${t.texto}</p>
      <button type="button" class="pastilla" onClick=${() => ir(it.ruta)}>${t.accion}</button></div>`;
  })}</div>`;
}

/** Botón ⚠ «Revisar» de una fila (48 px, aunque la fila tenga − y +). */
function BotonRevisar({ nombre, abierta, controla, onClick }) {
  return html`<button type="button" class="revisar" aria-expanded=${abierta ? 'true' : 'false'} aria-controls=${controla}
    aria-label=${T.lista.revisarAria(nombre)} onClick=${onClick}><${Ico} n="excl" /><span>${T.lista.revisar}</span></button>`;
}

/** Campo «Buscar producto» (el del sistema). */
function Buscador({ id, valor, onCambio, campo }) {
  return html`<div class="campo buscar"><label for=${id}>${T.lista.buscar}</label>
    <div class="buscar-caja"><${Ico} n="buscar" /><input ref=${campo} id=${id} type="search" enterkeyhint="search" autocomplete="off"
      spellcheck="false" placeholder=${T.lista.buscarEj} value=${valor} onInput=${(e) => onCambio(e.target.value)} /></div></div>`;
}

/** Línea de resumen de Productos: cuántos tienen algo por revisar; al tocarla, muestra solo esos. */
function Resumen({ solo, onCambio }) {
  const r = resumenRevisar();
  const partes = [r.porConfirmar && T.lista.porConfirmar(r.porConfirmar), r.internet && T.lista.deInternet(r.internet),
    r.sinDatos && T.lista.sinDatosN(r.sinDatos)].filter(Boolean);
  if (!partes.length) return html`<p class="chico">${T.lista.nadaRevisar}</p>`;
  return html`<button type="button" class="resumen" aria-pressed=${solo ? 'true' : 'false'} onClick=${() => onCambio(!solo)}>
    <${Ico} n="excl" /><span class="tx">${partes.join(' · ')}</span><span class="ver">${solo ? T.lista.verTodos : T.lista.verSolo}</span></button>`;
}

/**
 * La lista. seccion: 'imprimir' | 'productos'. fila(p, revisar): contenido de la fila de un producto (revisar = el
 * botón ⚠ «Revisar» o null). filaComponente(p): fila de los que no se venden solos. vacio: lo que se ve sin productos.
 */
export function ListaProductos({ seccion, fila, filaComponente, conResumen = false, vacio = null }) {
  const m = memoria[seccion];
  const [q, setQ] = useState(m.q);
  const [solo, setSolo] = useState(m.solo);
  const [abierta, setAbierta] = useState(null);
  const campo = useRef(null);
  const cambiarQ = (v) => { m.q = v; setQ(v); };
  const cambiarSolo = (v) => { m.solo = v; setSolo(v); };
  const todos = listaProductos();
  const comp = componentes();
  if (!todos.length && !comp.length) return vacio;
  const conAlgo = (p) => porRevisarDe(p.id).length > 0;
  const lista = filtrarPorNombre(solo ? todos.filter(conAlgo) : todos, q);
  const comps = solo ? [] : filtrarPorNombre(comp, q);
  const fil = (p, i, comoComponente) => {
    const items = porRevisarDe(p.id).filter((it) => !comoComponente || it.tipo !== 'sinDatos');
    const idT = `rev-${seccion}-${p.id}`;
    const ab = abierta === p.id;
    const boton = !comoComponente && items.length ? html`<${BotonRevisar} nombre=${p.product_name} abierta=${ab} controla=${idT}
      onClick=${() => setAbierta(ab ? null : p.id)} />` : null;
    return html`<li key=${p.id} class=${`prod${i === 0 ? ' primera' : ''}`}>${comoComponente ? filaComponente(p) : fila(p, boton)}
      ${ab && html`<${TarjetaRevisar} id=${idT} items=${items} />`}</li>`;
  };
  const borrar = () => { cambiarQ(''); campo.current?.focus(); };
  return html`
    <${Buscador} id=${`buscar-${seccion}`} valor=${q} onCambio=${cambiarQ} campo=${campo} />
    ${conResumen && html`<${Resumen} solo=${solo} onCambio=${cambiarSolo} />`}
    ${solo && html`<div class="filtro" role="status"><span>${T.lista.mostrandoSolo}</span>
      <${Btn} tipo="texto" onClick=${() => cambiarSolo(false)}>${T.lista.verTodos}<//></div>`}
    ${lista.length ? html`<ul class="tarjeta lista">${lista.map((p, i) => fil(p, i, false))}</ul>`
    : q && !comps.length ? html`<div class="tarjeta" role="status"><p>${T.lista.sinResultados(q.trim())}</p>
        <${Btn} tipo="secundario" onClick=${borrar}>${T.lista.borrar}<//></div>`
      : solo ? html`<div class="tarjeta" role="status"><p>${T.lista.nadaRevisar}</p>
        <${Btn} tipo="secundario" onClick=${() => cambiarSolo(false)}>${T.lista.verTodos}<//></div>` : null}
    ${comps.length > 0 && html`<section class="grupo" aria-labelledby=${`t-comp-${seccion}`}><h2 id=${`t-comp-${seccion}`}>${T.lista.noSeVenden}</h2>
      <p class="chico">${T.lista.noSeVendenD}</p>
      <ul class="tarjeta lista">${comps.map((p, i) => fil(p, i, true))}</ul></section>`}
  `;
}
