// Lista de productos de Imprimir y de Productos (14-12-2026, decisiones-3 (64) puntos 6 a 9): buscador siempre
// visible, todos los productos en una sola lista alfabética con ⚠ «Revisar» en la fila (despliega una tarjeta con lo
// que falta y una acción) y, al final y sin plegar, los que no se venden solos. En Productos, además, un cuadro con
// lo que hay por revisar y los filtros junto al buscador (16-12-2026).
import { html, useRef, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Btn, Ico, ir } from '../ui.js';
import { listaProductos, componentes, porRevisarDe, resumenRevisar, grupoDe } from '../productos-info.js';
import { filtrarPorNombre } from '../buscar.js';
import { textoAviso } from '../avisos.js';
import { nombreLinea, arregloTexto } from './datos.js';
import { limpio, comoNombre, conEseNombre } from '../nombres.js';
import { estado } from '../datos/almacen.js';

// La búsqueda, el filtro y la tarjeta «Revisar» abierta de cada sección se conservan al ir a un producto y volver
// (no se guardan): «Ir a imprimir» vuelve a Imprimir tal como estaba (18-12-2026)
const memoria = { imprimir: { q: '', filtro: null, abierta: null }, productos: { q: '', filtro: null, abierta: null } };
/** Deja la búsqueda de una sección con ese texto y sin filtro (para que se vea un producto recién agregado). */
export const buscarEn = (seccion, q) => Object.assign(memoria[seccion], { q, filtro: null });

/** Texto y acción de cada cosa por revisar (productos-info.js → porRevisarDe). */
function textoRevisar(it) {
  const L = T.lista;
  if (it.tipo === 'texto') return arregloTexto(it.id, it.aviso);
  if (it.tipo === 'internet') return { texto: L.internet, accion: L.sacarFotos };
  if (it.tipo === 'sinDatos') return it.mezcla ? { texto: L.sinDatosMezcla, accion: L.armarReceta } : { texto: L.sinDatos, accion: L.sacarFotos };
  if (it.tipo === 'planta') return { texto: L.planta(it.texto), accion: L.verDatos };
  if (it.tipo === 'pedido') return { texto: T.internet.pedido, accion: L.sacarFotos };
  if (it.tipo === 'noDice') return { texto: L.noDice(nombreLinea(it.campo)), accion: L.cambiar };
  if (it.tipo === 'leidos') return { texto: T.avisos.leidos(it.dudosos, it.porConfirmar), accion: L.verDatos };
  return textoAviso(it.aviso);
}

/** Tarjeta que se despliega bajo la fila con lo que falta, cada cosa con su acción. */
function TarjetaRevisar({ id, items }) {
  return html`<div class="rev-tarjeta" id=${id}>${items.map((it, i) => {
    const t = textoRevisar(it);
    return html`<div class="rev-item" key=${i}><p>${t.texto}</p>
      <button type="button" class="pastilla" onClick=${t.hacer ?? (() => ir(it.ruta))}>${t.accion}</button>
      ${it.internet && html`<button type="button" class="pastilla" onClick=${() => ir(it.internet)}>${T.lista.rellenar}</button>`}</div>`;
  })}</div>`;
}

/** Botón ⚠ «Revisar» de una fila (48 px, aunque la fila tenga − y +). */
function BotonRevisar({ nombre, abierta, controla, onClick }) {
  return html`<button type="button" class="revisar" aria-expanded=${abierta ? 'true' : 'false'} aria-controls=${controla}
    aria-label=${T.lista.revisarAria(nombre)} onClick=${onClick}><${Ico} n="excl" /><span>${T.lista.revisar}</span></button>`;
}

/**
 * Campo «Buscar producto». La ✕ es propia (24-12-2026): la del navegador es chica y solo se ve mientras se escribe. Borra
 * sin abrir el teclado si estaba cerrado; si se estaba escribiendo, el teclado sigue abierto para buscar otra cosa.
 */
function Buscador({ id, valor, onCambio, campo }) {
  return html`<div class="campo buscar"><label for=${id}>${T.lista.buscar}</label>
    <div class="buscar-caja"><${Ico} n="buscar" /><input ref=${campo} id=${id} type="search" enterkeyhint="search" autocomplete="off"
      spellcheck="false" placeholder=${T.lista.buscarEj} value=${valor} onInput=${(e) => onCambio(e.target.value)} />
      ${valor && html`<button type="button" class="borrar-x" aria-label=${T.lista.borrar}
        onMouseDown=${(e) => e.preventDefault()} onClick=${() => onCambio('')}><${Ico} n="cerrar" /></button>`}</div></div>`;
}

/**
 * Sin resultados (24-12-2026): además de borrar la búsqueda, ofrece agregar un producto con ese nombre, si ninguno calza
 * con lo buscado (tampoco fuera del filtro). El nombre se confirma en la pantalla siguiente.
 */
function SinResultados({ seccion, q, filtro, todos, onBorrar, onQuitarFiltro }) {
  const existe = filtrarPorNombre(todos, q).length > 0 || conEseNombre(q, estado.products);
  const nuevo = limpio(q).length >= 3 && !existe ? comoNombre(q) : null;
  return html`<div class="tarjeta" role="status">
    <p>${filtro ? T.lista.sinResultadosFiltro(q.trim(), T.lista.filtro[filtro]) : T.lista.sinResultados(q.trim(), nuevo)}</p>
    ${nuevo && html`<${Btn} tipo="secundario" ico="mas" onClick=${() => ir(`/nuevo/nombre/${seccion}/${encodeURIComponent(nuevo)}`)}>
      <span class="parte">${T.lista.agregar(nuevo)}</span><//>`}
    ${filtro && html`<${Btn} tipo="secundario" onClick=${onQuitarFiltro}>${T.lista.quitarFiltro}<//>`}
    <${Btn} tipo="texto" onClick=${onBorrar}>${T.lista.borrar}<//></div>`;
}

const GRUPOS = ['conf', 'int', 'sin', 'ok'];

/**
 * Cuadro de Productos: cuántos tienen algo por revisar, uno por línea (23-12-2026). No se toca: para ver solo algunos
 * están los filtros.
 */
function Resumen({ n }) {
  const partes = [n.conf && T.lista.porConfirmar(n.conf), n.int && T.lista.deInternet(n.int), n.sin && T.lista.sinDatosN(n.sin)].filter(Boolean);
  if (!partes.length) return html`<p class="chico">${T.lista.nadaRevisar}</p>`;
  return html`<div class="resumen"><${Ico} n="excl" /><ul class="tx">${partes.map((x) => html`<li key=${x}>${x}</li>`)}</ul></div>`;
}

/**
 * Botón «Filtros» junto al buscador (16-12-2026). Con un filtro puesto queda relleno y suma una ✕ (48 px) que lo quita;
 * «Filtros» sigue abriendo las opciones para cambiarlo.
 */
function BotonFiltros({ filtro, abierto, onAbrir, onQuitar }) {
  return html`<div class=${`filtros${filtro ? ' on' : ''}`}>
    <button type="button" class="filtrar" aria-expanded=${abierto ? 'true' : 'false'} aria-controls="opciones-filtro" onClick=${onAbrir}><${Ico} n="filtro" />${T.lista.filtros}</button>
    ${filtro && html`<button type="button" class="filtrar equis" aria-label=${T.lista.quitarFiltro} onClick=${onQuitar}><${Ico} n="cerrar" /></button>`}</div>`;
}

function OpcionesFiltro({ n, filtro, onElegir }) {
  return html`<div id="opciones-filtro" class="tarjeta lista" role="group" aria-label=${T.lista.mostrarSolo}>${GRUPOS.filter((g) => n[g] || g === filtro).map((g) => html`
    <button type="button" key=${g} class="opf" aria-pressed=${filtro === g ? 'true' : 'false'} onClick=${() => onElegir(g)}>
      <span class="m" aria-hidden="true">${filtro === g && html`<${Ico} n="check" />`}</span>
      <span class="tx"><span class="n">${T.lista.filtro[g]}</span><span class="d">${T.lista.productos(n[g])}</span></span></button>`)}</div>`;
}

/**
 * La lista. seccion: 'imprimir' | 'productos'. fila(p, revisar): contenido de la fila de un producto (revisar = el
 * botón ⚠ «Revisar» o null). filaComponente(p): fila de los que no se venden solos. vacio: lo que se ve sin productos.
 * conResumen: el cuadro con lo que hay por revisar (Productos). conFiltros: «Filtros ✕» junto al buscador (Productos y,
 * desde el 18-12-2026, Imprimir).
 */
export function ListaProductos({ seccion, fila, filaComponente, conResumen = false, conFiltros = conResumen, vacio = null }) {
  const m = memoria[seccion];
  const [q, setQ] = useState(m.q);
  const [filtro, setFiltro] = useState(m.filtro);
  const [abrirFiltros, setAbrirFiltros] = useState(false);
  const [abierta, setAbiertaEstado] = useState(m.abierta);
  const setAbierta = (v) => { m.abierta = v; setAbiertaEstado(v); };
  const campo = useRef(null);
  const cambiarQ = (v) => { m.q = v; setQ(v); };
  const cambiarFiltro = (v) => { m.filtro = v; setFiltro(v); setAbrirFiltros(false); };
  const todos = listaProductos();
  const comp = componentes();
  if (!todos.length && !comp.length) return vacio;
  const n = conFiltros ? resumenRevisar() : null;
  const f = conFiltros ? filtro : null;
  const lista = filtrarPorNombre(f ? todos.filter((p) => grupoDe(p) === f) : todos, q);
  const comps = f ? [] : filtrarPorNombre(comp, q);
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
    ${conResumen && html`<${Resumen} n=${n} />`}
    <div class="busca-fila"><${Buscador} id=${`buscar-${seccion}`} valor=${q} onCambio=${cambiarQ} campo=${campo} />
      ${conFiltros && html`<${BotonFiltros} filtro=${f} abierto=${abrirFiltros} onAbrir=${() => setAbrirFiltros(!abrirFiltros)} onQuitar=${() => cambiarFiltro(null)} />`}</div>
    ${conFiltros && abrirFiltros && html`<${OpcionesFiltro} n=${n} filtro=${f} onElegir=${(g) => cambiarFiltro(g === f ? null : g)} />`}
    ${conFiltros && html`<p class=${f ? '' : 'solo-lector'} role="status">${f ? T.lista.filtroActivo(T.lista.filtro[f], n[f]) : ''}</p>`}
    ${lista.length ? html`<ul class="tarjeta lista">${lista.map((p, i) => fil(p, i, false))}</ul>`
    : q && !comps.length ? html`<${SinResultados} seccion=${seccion} q=${q} filtro=${f} todos=${[...todos, ...comp]} onBorrar=${borrar} onQuitarFiltro=${() => cambiarFiltro(null)} />`
      : f ? html`<div class="tarjeta" role="status"><p>${T.lista.filtroActivo(T.lista.filtro[f], 0)}</p>
        <${Btn} tipo="secundario" onClick=${() => cambiarFiltro(null)}>${T.lista.verTodos}<//></div>` : null}
    ${comps.length > 0 && html`<section class="grupo" aria-labelledby=${`t-comp-${seccion}`}><h2 id=${`t-comp-${seccion}`}>${T.lista.noSeVenden}</h2>
      <p class="chico">${T.lista.noSeVendenD}</p>
      <ul class="tarjeta lista">${comps.map((p, i) => fil(p, i, true))}</ul></section>`}
  `;
}
