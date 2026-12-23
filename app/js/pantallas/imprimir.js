// Imprimir etiquetas (ronda 4 y 4b): elegir, peso (y pasas del Mix), revisar, imprimir desde el teléfono (ventana de
// imprimir del sistema, desde el 18-11-2026; antes la app de Epson) o desde el PC (con la impresora de etiquetas), listo
// y ayuda. La hoja la arma el dispositivo con la etiqueta guardada de cada producto.
import { html, useEffect, useState, useRef } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Cab, Btn, Fila, Nota, Info, Ico, Opcion, Detalle, ir, avisar, pl, fecha, hora, gramos } from '../ui.js';
import { Pantalla } from '../marco.js';
import { estado, useAlmacen, guardarSeleccion, guardarProducto, anotarImpresion, agregarParaImprimir, quitarParaImprimir } from '../datos/almacen.js';
import { listaProductos, componentes, faltaCompletar, faltaNorma, conInternet, fotosParaInternet } from '../productos-info.js';
import { ListaProductos } from './lista.js';
import { planHojas, hojaPdf, hojaPagina, vistaPrevia, prepararLista, conPdf, indicePeso } from '../etiquetas.js';
import { VistaEtiqueta } from '../vista-etiqueta.js';
import { EditorCampo, nombreLinea, valorLinea, confirmarCampo, proveedorNoDice } from './datos.js';
import { textoReceta } from './receta.js';
import { nextFreeBarcode } from '../../../src/barcodes.js';
import { labelBox } from '../../../src/sheet/plan.js';
import { sheetCss, sheetSections } from '../../../src/sheet/page.js';
import { LABEL_FONTS } from '../../../src/render/label-pdf.js';
import { MM } from '../../../src/template/geometry.js';
import { GuiaTelefono } from './impresora.js';
import { PedidosDev } from '../pedidos-dev.js';

export const esTelefono = () => /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

// ---- Selección (cuántas etiquetas de cada producto, con su peso y variante) ----
const nombre = (id) => estado.products.get(id)?.product_name ?? id;
/** Peso y variante por defecto: los de la última impresión del producto o su primera presentación. */
export function porDefecto(id) {
  const p = estado.products.get(id);
  return { peso: p.last_print?.net_weight_g ?? p.presentations?.[0]?.net_weight_g ?? 50, variante: p.last_print?.variant ?? {} };
}
const sel = () => estado.seleccion;
export const lista = () => Object.entries(sel()).filter(([id, s]) => s.n > 0 && estado.products.has(id))
  .map(([id, s]) => ({ id, n: s.n, peso: s.peso, variante: s.variante ?? {}, ...(s.receta ? { receta: s.receta } : {}) }))
  .sort((a, b) => nombre(a.id).localeCompare(nombre(b.id), 'es'));
const total = (l) => l.reduce((s, x) => s + x.n, 0);
/** Selección con las cantidades de una impresión anterior o de un trabajo (los productos que ya no están se saltan). */
const seleccionDe = (items) => Object.fromEntries(items.filter((it) => estado.products.has(it.id))
  .map((it) => [it.id, { n: it.n, peso: it.peso, variante: it.variante ?? {}, ...(it.receta ? { receta: it.receta } : {}) }]));

async function poner(id, n) {
  const s = { ...sel() };
  if (n <= 0) delete s[id]; else s[id] = { ...(s[id] ?? porDefecto(id)), n };
  await guardarSeleccion(s);
}
/** Desde la ficha: «Imprimir etiquetas» pone 1 si no había y lleva a Imprimir. */
export async function agregarAImprimir(id) {
  if (!(sel()[id]?.n > 0)) await poner(id, 1);
  ir('/imprimir');
}

/** Variantes de un Mix: componentes con alternativas. */
function opcionesVariante(p) {
  return (p.recipe?.components ?? []).filter((c) => c.alternatives?.length)
    .map((c) => ({ componente: c.product, opciones: [c.product, ...c.alternatives] }));
}
const textoVariante = (p, variante) => opcionesVariante(p).map((o) => (estado.products.get(variante?.[o.componente] ?? o.componente)?.product_name ?? '').toLowerCase()).filter(Boolean).join(', ');
/** «150 g · pasas rubias» o, con una receta solo para esta vez, «150 g · receta de esta vez». */
const extra = (id, s) => (s.receta ? T.imprimir.recetaVez : textoVariante(estado.products.get(id), s.variante));
const detalle = (id, s) => [gramos(s.peso), extra(id, s)].filter(Boolean).join(' · ');

function useHojas(l) {
  const [h, setH] = useState(null);
  const clave = JSON.stringify([l, estado.version]);
  useEffect(() => {
    let vivo = true;
    if (!l.length) { setH({ hojas: 0, libres: 0 }); return undefined; }
    planHojas(l).then((r) => vivo && setH(r)).catch(() => vivo && setH(null));
    return () => { vivo = false; };
  }, [clave]);
  return h;
}

/**
 * Pastilla del peso («100 g ▾»). En una mezcla con pasas (o con una receta para esta vez), «50 g | Pasas / rubias ▾»:
 * con letra Normal, las pasas en dos líneas para que quepa en la fila de − y +; con letra Grande o Muy grande, la
 * pastilla va sola en su línea y en una línea («50 g | Pasas rubias ▾»), salvo que no quepa (18-12-2026).
 */
function ChipPeso({ p, s }) {
  const x = extra(p.id, s);
  const abrir = () => ir(`/imprimir/peso/${p.id}`);
  const nombreAria = T.imprimir.cambiarPeso(p.product_name, detalle(p.id, s));
  if (!x) return html`<button type="button" class="chip" aria-label=${nombreAria} onClick=${abrir}><span>${gramos(s.peso)}</span><${Ico} n="abajo" /></button>`;
  const [uno, ...resto] = x.split(' ');
  return html`<button type="button" class="chip mix" aria-label=${nombreAria} onClick=${abrir}><span class="g">${gramos(s.peso)}</span>
    <span class="sep" aria-hidden="true"></span><span class="var"><span>${uno.charAt(0).toUpperCase() + uno.slice(1)}</span>${resto.length > 0 && html` <span>${resto.join(' ')}</span>`}</span>
    <${Ico} n="abajo" /></button>`;
}

/**
 * Fila de un producto en Imprimir: nombre y ⚠ «Revisar» si hace falta; abajo, el peso («100 g ▾», se toca para cambiarlo)
 * a la izquierda de − y + (16-12-2026). También los que todavía no tienen sus datos: su etiqueta sale con lo que haya
 * (23-12-2026).
 */
function filaImprimir(p, revisar) {
  const s = sel()[p.id] ?? porDefecto(p.id);
  const n = s.n ?? 0;
  return html`<div class=${`item${n ? ' si' : ''}`}><span class="n">${p.product_name}</span>${revisar}
    <span class="abajo"><${ChipPeso} p=${p} s=${s} />
    <span class="cont" role="group" aria-label=${p.product_name}>
      <button type="button" aria-label=${T.imprimir.menos(p.product_name)} aria-disabled=${n ? undefined : 'true'} onClick=${() => n && poner(p.id, n - 1)}><${Ico} n="menos" /></button>
      <output class=${n ? 'si' : ''} aria-live="polite" aria-label=${T.imprimir.cuantas(n, p.product_name)}>${n}</output>
      <button type="button" aria-label=${T.imprimir.mas(p.product_name)} onClick=${() => poner(p.id, n + 1)}><${Ico} n="mas" /></button></span></span></div>`;
}

export function Elegir() {
  useAlmacen();
  const hay = listaProductos().length + componentes().length > 0;
  const l = lista();
  const h = useHojas(l);
  const t = total(l);
  const ultima = estado.impresiones[estado.impresiones.length - 1];
  const tel = esTelefono();
  const quitarTodas = async () => {
    const antes = sel();
    await guardarSeleccion({});
    avisar(T.imprimir.quitadas(t), () => guardarSeleccion(antes));
  };
  const repetir = async () => {
    const antes = sel();
    await guardarSeleccion(seleccionDe(ultima.items));
    avisar(T.imprimir.repetida, () => guardarSeleccion(antes));
  };
  const resumen = t ? T.imprimir.resumen(pl(t, 'etiqueta', 'etiquetas'), h ? pl(h.hojas, 'hoja', 'hojas') : '…') : T.imprimir.tocaMas;
  return html`<${Pantalla} sec="imprimir" raiz titulo=${T.imprimir.titulo}
    fijo=${hay && html`<${Btn} deshabilitado=${!t} alDeshabilitado=${() => avisar(T.imprimir.eligeUna)} onClick=${() => ir('/imprimir/revisar')}>
      <span>${T.imprimir.revisarImprimir}</span><small>${resumen}</small><//>`}>
    <${PedidosDev} />
    ${!tel && estado.paraImprimir.length > 0 && html`<section class="grupo"><h2>${T.imprimir.paraImprimir(estado.paraImprimir.length)}</h2>
      <div class="tarjeta lista">${estado.paraImprimir.map((tr, i) => html`<${Fila} key=${tr.id} primera=${i === 0} n=${T.imprimir.mandada}
        d=${T.imprimir.mandadaD(`${fecha(tr.fecha)} a las ${hora(tr.fecha)}`, pl(tr.etiquetas, 'etiqueta', 'etiquetas'), `${pl(tr.hojas, 'hoja', 'hojas')} carta`)}
        onClick=${() => usarTrabajo(tr)} />`)}</div></section>`}
    ${ultima && html`<button class="tile" type="button" onClick=${repetir}><span class="ico"><${Ico} n="repetir" /></span><span class="tx">
      <span class="t">${T.imprimir.repetir}</span><span class="d">${T.imprimir.repetirD(fecha(ultima.fecha), ultima.items.map((x) => `${x.n} ${x.nombre}`).join(', ').replace(/, ([^,]*)$/, ' y $1'))}</span></span></button>`}
    ${hay && (t ? html`<div class="elegidas"><p class="chico" role="status">${T.imprimir.elegidas(t)}</p>
        <${Btn} tipo="texto" onClick=${quitarTodas}>${T.imprimir.quitarTodas}<//></div>` : html`<p class="chico">${T.imprimir.elige}</p>`)}
    <${ListaProductos} seccion="imprimir" conFiltros fila=${filaImprimir} filaComponente=${(p) => filaImprimir(p, null)}
      vacio=${html`<div class="tarjeta"><p>${T.imprimir.sinProductos}</p><${Btn} tipo="secundario" onClick=${() => ir('/productos')}>${T.imprimir.irProductos}<//></div>`} />
  <//>`;
}

async function usarTrabajo(tr) {
  await guardarSeleccion(seleccionDe(tr.items));
  trabajoActual = tr.id;
  ir('/imprimir/pc');
}
let trabajoActual = null;

// ---- Peso neto (y pasas del Mix) ----
export function Peso({ id, desde }) {
  useAlmacen();
  const p = estado.products.get(id);
  const s = sel()[id] ?? { ...porDefecto(id), n: 0 };
  const pesos = [...new Set([s.peso, ...(p?.presentations ?? []).map((x) => x.net_weight_g)])];
  const [eleccion, setEleccion] = useState(String(s.peso));
  const [otro, setOtro] = useState('');
  const [variante, setVariante] = useState(s.variante ?? {});
  const [codigo, setCodigo] = useState(null);   // decisión sobre el peso nuevo: 'asignado' | 'sin'
  const campo = useRef(null);
  if (!p) return null;
  const pesoOtro = Number(otro.replace(',', '.'));
  const otroOk = Number.isFinite(pesoOtro) && pesoOtro >= 1 && pesoOtro <= 5000;
  const peso = eleccion === 'otro' ? (otroOk ? pesoOtro : null) : Number(eleccion);
  const nuevo = peso != null && indicePeso(p, peso) < 0;
  const vars = s.receta ? [] : opcionesVariante(p);   // con una receta para esta vez, los ingredientes ya están elegidos
  const sinReceta = async () => {
    const { receta: _, ...resto } = sel()[id] ?? s;
    await guardarSeleccion({ ...sel(), [id]: resto });
  };
  const volver = () => ir(desde === 'revisar' ? '/imprimir/revisar' : '/imprimir', { comoEstaba: true });
  const libre = nextFreeBarcode(estado.company ?? {}, estado.products);
  const viejo = p.presentations?.find((x) => x.barcode)?.net_weight_g;

  const crearPresentacion = async (barcode) => {
    const pr = { net_weight_g: peso, container: p.presentations?.[0]?.container ?? 'small_pouch', barcode, barcode_source: barcode ? 'own' : null };
    const antes = p.presentations;
    await guardarProducto({ ...p, presentations: [...(p.presentations ?? []), pr] });
    setCodigo(barcode ? 'asignado' : 'sin');
    avisar(barcode ? T.peso.asignado(barcode) : T.peso.sinCodigo(gramos(peso)), async () => {
      await guardarProducto({ ...estado.products.get(id), presentations: antes });
      setCodigo(null);
    });
  };
  const usar = async () => {
    if (peso == null) { campo.current?.focus(); return; }
    if (nuevo) { avisar(T.peso.nuevo(gramos(peso))); return; }
    await guardarSeleccion({ ...sel(), [id]: { n: Math.max(1, s.n), peso, variante, ...(s.receta ? { receta: s.receta } : {}) } });
    await guardarProducto({ ...estado.products.get(id), last_print: { net_weight_g: peso, variant: variante } });
    volver();
  };
  const textoUsar = peso == null ? T.peso.usar(T.peso.otro.toLowerCase())
    : vars.length ? T.peso.usarMix(gramos(peso), textoVariante(p, variante).replace(/^pasas /, '')) : T.peso.usar(gramos(peso));
  return html`<${Pantalla} sec="imprimir" titulo=${p.product_name}
    cab=${html`<${Cab} volver=${volver} donde=${desde === 'revisar' ? T.revisar.titulo : T.imprimir.titulo} />`}>
    <div class="grupo"><h2 id="t-peso">${T.peso.titulo}</h2>
      <div class="tarjeta lista" role="radiogroup" aria-labelledby="t-peso">
        ${pesos.map((g, i) => html`<${Opcion} key=${g} nombre="peso" valor=${String(g)} elegido=${eleccion === String(g)} n=${gramos(g)}
          d=${i === 0 && p.last_print ? T.peso.ultima : null} onElegir=${(v) => { setEleccion(v); setCodigo(null); }} />`)}
        <${Opcion} nombre="peso" valor="otro" elegido=${eleccion === 'otro'} n=${T.peso.otro} onElegir=${(v) => { setEleccion(v); setCodigo(null); setTimeout(() => campo.current?.focus(), 0); }} />
      </div>
      ${eleccion === 'otro' && html`<div class="campo"><label for="otro-peso">${T.peso.gramos}</label>
        <input id="otro-peso" ref=${campo} inputmode="numeric" autocomplete="off" value=${otro} aria-describedby="otro-ayuda"
          onInput=${(e) => { setOtro(e.target.value); setCodigo(null); }} />
        <span id="otro-ayuda" class="ayuda">${otro && !otroOk ? html`<span class="error">${T.peso.gramosMal}</span>` : T.peso.gramosAyuda}</span></div>`}
    </div>
    ${nuevo && !codigo && html`<div class="nota" role="group"><${Ico} n="alerta" /><span class="tx">${T.peso.nuevo(gramos(peso), viejo && gramos(viejo))}</span>
      <div class="fila-botones" style="flex-basis:100%">
        ${libre ? html`<${Btn} tipo="secundario" chico onClick=${() => crearPresentacion(libre)}>${T.peso.asignar(libre)}<//>`
          : html`<p>${T.peso.noQuedan}</p>`}
        <${Btn} tipo="secundario" chico onClick=${() => crearPresentacion(null)}>${T.peso.dejarSin}<//></div></div>`}
    ${codigo === 'sin' && html`<div class="info"><${Ico} n="info" /><div><p>${T.peso.sinCodigo(gramos(peso))}</p>
      <button type="button" class="btn texto" onClick=${() => ir('/codigos')}>${T.peso.verCodigos}</button></div></div>`}
    ${vars.map((v) => html`<div class="grupo" key=${v.componente}><h2 id=${`t-${v.componente}`}>${T.peso.pasasT}</h2>
      <div class="tarjeta lista" role="radiogroup" aria-labelledby=${`t-${v.componente}`}>
        ${v.opciones.map((o, i) => {
          const op = estado.products.get(o);
          const elegido = (variante[v.componente] ?? v.componente) === o;
          return html`<${Opcion} key=${o} nombre=${v.componente} valor=${o} elegido=${elegido} n=${op?.product_name ?? o}
            d=${!op ? T.peso.sinFicha : op.status === 'pending' ? T.peso.porCompletar : i === 0 ? T.peso.deSiempre : null}
            onElegir=${(val) => { const x = estado.products.get(val); if (!x || x.status === 'pending') { avisar(`${x ? T.peso.porCompletar : T.peso.sinFicha}.`); return; } setVariante(val === v.componente ? {} : { ...variante, [v.componente]: val }); }} />`;
        })}</div></div>`)}
    ${p.type === 'mix' && html`<div class="grupo"><h2>${T.peso.recetaT}</h2><div class="tarjeta lista">
      <${Fila} primera n=${s.receta ? T.peso.recetaVez : T.ficha.receta} d=${textoReceta(s.receta ?? p.recipe) || T.ficha.sinReceta} onClick=${() => ir(`/imprimir/receta/${id}${desde === 'revisar' ? '/revisar' : ''}`)} /></div>
      ${s.receta && p.recipe && html`<${Btn} tipo="texto" onClick=${sinReceta}>${T.peso.recetaVolver}<//>`}</div>`}
    ${vars.length > 0 && html`<${Info}>${T.peso.anotadas}<//>`}
    ${!vars.length && html`<p class="chico">${T.peso.proxima}</p>`}
    <${Btn} onClick=${usar}>${textoUsar}<//>
  <//>`;
}

// ---- Revisar ----
/** Etiquetas (contando copias) ya listas. */
const listasDe = (l, hechas) => l.filter((it) => hechas.includes(it.id)).reduce((s, it) => s + it.n, 0);

/**
 * Prepara (o trae del dispositivo) la etiqueta de cada producto elegido. respaldo: las que el servidor no pudo hacer y
 * se imprimen con la etiqueta armada en este dispositivo. reintentar(): vuelve a pedirlas.
 */
function usePreparar(l) {
  const [r, setR] = useState(null);   // { de: vuelta a la que corresponde, …estado }
  const [intento, setIntento] = useState({ clave: null, n: 0 });
  const clave = JSON.stringify([l, estado.version]);
  const n = intento.clave === clave ? intento.n : 0;
  useEffect(() => {
    let vivo = true;
    prepararLista(l, (x) => setR({ ...x, de: `${clave}#${n}` }), () => vivo);
    return () => { vivo = false; };
  }, [clave, n]);
  // Lo de la vuelta anterior no cuenta: si no, al reintentar se vería un resultado que todavía no existe
  const actual = r?.de === `${clave}#${n}` ? r : { listo: false, problemas: [], hechas: [], respaldo: [] };
  return { ...actual, intento: n, reintentar: () => setIntento({ clave, n: n + 1 }) };
}

/** Aviso único de las etiquetas de respaldo (texto corto, aprobado el 16-12-2026); no frena la impresión. */
function AvisoRespaldo({ prep }) {
  const r = prep.respaldo;
  if (!prep.listo || !r.length) return null;
  const sinInternet = r.every((x) => x.code === 'sin_conexion');
  const texto = prep.intento && !sinInternet ? T.revisar.todavia(r.length) : T.revisar.distinta(nombre(r[0].id), r.length, sinInternet);
  return html`<div class="pila" role="status"><${Nota} accion=${T.comun.reintentar} onAccion=${prep.reintentar}>${texto}<//>
    ${!sinInternet && html`<${Detalle}>${T.revisar.causa[r[0].code] ?? T.revisar.causa.servidor} ${r[0].detalle}<//>`}</div>`;
}

/**
 * Líneas que no salen en la etiqueta de un pedido («Origen», «Puede contener», «Contiene»), con «Completar» en la misma
 * pantalla: confirmar lo leído, escribirlo o «El proveedor no lo dice» (16-12-2026).
 */
function FaltaCompletar({ it, abierta, onAbrir }) {
  return faltaCompletar(it).map(({ id, lineas }) => {
    const k = `${it.id}/${id}`;
    const ab = abierta === k;
    const p = estado.products.get(id);
    const { campo, valor } = lineas[0];
    const nombres = lineas.map((x) => nombreLinea(x.campo));
    return html`<div key=${k} class=${ab ? 'completar' : ''}>
      <${Nota} accion=${ab ? T.revisar.cerrar : T.revisar.completar} onAccion=${() => onAbrir(ab ? null : k)}>
        ${id === it.id ? T.revisar.sinLineas(nombre(id), nombres) : T.revisar.sinLineasDe(nombre(it.id), nombre(id), nombres)}<//>
      ${ab && html`<div class="tarjeta" key=${campo} role="group" aria-label=${`${nombreLinea(campo)}, ${p.product_name}`}>
        <h2>${`${nombreLinea(campo)}: ${p.product_name}`}</h2>
        ${valor != null && html`<p>${T.revisar.leido(valorLinea(p, campo))}</p>
          <${Btn} onClick=${() => confirmarCampo(id, campo, valorLinea(p, campo))}>${T.revisar.confirmarLeido}<//>`}
        ${campo !== 'contains' && valor == null && html`<${Btn} tipo="secundario" ico="nodice" onClick=${() => proveedorNoDice(id, campo)}>${T.revisar.noDice}<//>`}
        <${EditorCampo} id=${id} campo=${campo} /></div>`}</div>`;
  });
}

/**
 * Aviso de una etiqueta a la que le falta algo principal que pide la norma (23-12-2026): qué falta y cómo completarlo. No
 * frena: el botón de abajo dice «Imprimir igual».
 */
function FaltaNorma({ it, f }) {
  const [ico, accion, ruta] = { fotos: ['camara', T.ficha.sacarFotos, `/productos/${f.id}/fotos/nuevas`],
    receta: [null, T.lista.armarReceta, `/imprimir/receta/${f.id}/revisar`], datos: [null, T.revisar.completar, `/productos/${f.id}/datos`] }[f.accion];
  return html`<${Nota} accion=${accion} ico=${ico} onAccion=${() => ir(ruta)}>${T.revisar.norma(nombre(it.id), f.falta, f.sellos)}<//>`;
}

/** Miniatura de una hoja: las etiquetas en su lugar sobre la página carta. */
// Cada etiqueta se ve apenas está lista; mientras tanto, su lugar es un rectángulo gris del mismo tamaño con
// «Preparando…» (o «Falta» si no se pudo preparar). 18-11-2026, opción A.
function Miniatura({ pagina, vistas, plan, items, lista: ok, fallo }) {
  const W = plan.paper.width, H = plan.paper.height;
  return html`<span class="pag" aria-hidden="true">${pagina.items.map((it) => {
    const v = vistas[it.index];
    const m = items?.[it.index];
    const b = v?.html ? labelBox(v.result.cut, v.result.freeEnd) : m ? labelBox(m.cut, m.freeEnd) : null;
    if (!b) return null;
    const caja = `position:absolute;left:${((it.xMm + b.leftPx / MM) / W) * 100}%;top:${(it.yMm / H) * 100}%;width:${(b.widthMm / W) * 100}%`;
    if (v?.html && ok(it.id)) return html`<div key=${it.index} style=${caja}><${VistaEtiqueta} vista=${v} zona="tira" alt="" /></div>`;
    return html`<div key=${it.index} class=${`hueco${fallo(it.id) ? ' falla' : ''}`} style=${`${caja};aspect-ratio:${b.widthMm}/${b.heightMm}`}>
      <span>${fallo(it.id) ? T.revisar.huecoFalta : T.revisar.huecoPreparando}</span></div>`;
  })}</span>`;
}

export function Revisar() {
  useAlmacen();
  const l = lista();
  const h = useHojas(l);
  const prep = usePreparar(l);
  const [vistas, setVistas] = useState([]);
  const [abierta, setAbierta] = useState(null);
  const tel = esTelefono();
  useEffect(() => {
    let vivo = true;
    (async () => {
      const out = [];
      for (const it of l) {
        const v = await vistaPrevia(it.id, it).catch(() => null);
        for (let k = 0; k < it.n; k++) out.push(v);
        if (vivo) setVistas([...out]);
      }
    })();
    return () => { vivo = false; };
  }, [JSON.stringify([l, estado.version])]);
  const t = total(l);
  const norma = new Map(l.map((it) => [it.id, faltaNorma(it)]).filter(([, f]) => f));
  const faltan = prep.problemas;
  const listo = prep.listo && !faltan.length;         // se puede imprimir (con la del servidor o la de respaldo)
  const listoPdf = listo && !prep.respaldo.length;    // el PDF necesita la del servidor
  const hecha = (id) => prep.hechas.includes(id) || prep.respaldo.some((x) => x.id === id);
  const imprimir = () => ir(tel ? '/imprimir/telefono' : '/imprimir/pc');
  // Rellenar la hoja (14-12-2026, opción A): los espacios libres se calculan con el largo del último producto, el
  // mismo que se ofrece agregar
  const ultimo = l[l.length - 1];
  const rellenar = async () => {
    const antes = sel();
    const n = h.libres;
    await poner(ultimo.id, ultimo.n + n);
    avisar(T.revisar.agregadas(n, nombre(ultimo.id)), () => guardarSeleccion(antes));
  };
  return html`<${Pantalla} sec="imprimir" titulo=${T.revisar.titulo}
    cab=${html`<${Cab} volver="/imprimir" etiquetaVolver="Volver a elegir los productos" donde=${T.imprimir.titulo} />`}>
    <${AvisoRespaldo} prep=${prep} />
    ${l.filter((it) => norma.has(it.id)).map((it) => html`<${FaltaNorma} key=${`n-${it.id}`} it=${it} f=${norma.get(it.id)} />`)}
    ${l.filter((it) => !norma.has(it.id)).map((it) => html`<${FaltaCompletar} key=${`f-${it.id}`} it=${it} abierta=${abierta} onAbrir=${setAbierta} />`)}
    ${l.filter(conInternet).map((it) => {
      // Aviso de datos de internet con «Sacar fotos de la bolsa» (18-12-2026); al terminar, «Ir a imprimir» vuelve aquí
      const f = fotosParaInternet(it);
      return html`<${Nota} key=${`i-${it.id}`} accion=${f && T.ficha.sacarFotos} ico="camara"
        onAccion=${() => ir(`/productos/${f}/fotos/nuevas`)}>${T.revisar.internet(nombre(it.id))}<//>`;
    })}
    ${!l.length ? html`<p class="chico">${T.revisar.nada}</p>` : html`<ul class="tarjeta lista">${l.map((it, i) => html`<li key=${it.id}>
      <${Fila} primera=${i === 0} n=${nombre(it.id)} d=${T.revisar.linea(pl(it.n, 'etiqueta', 'etiquetas'), gramos(it.peso), extra(it.id, it))}
        onClick=${() => ir(`/imprimir/peso/${it.id}/revisar`)} /></li>`)}</ul>`}
    ${faltan.map((f) => html`<${Nota} key=${f.id}>${f.code === 'incompleta' ? T.revisar.incompleta(nombre(f.id)) : T.revisar.errorEtiqueta(nombre(f.id))}<//>`)}
    ${h?.plan && html`<div class="grupo"><h2>${T.revisar.asi}</h2>
      <div class="hojas">${h.plan.pages.map((pg, i) => html`<div class="hoja" key=${i}>
        <${Miniatura} pagina=${pg} vistas=${vistas} plan=${h.plan} items=${h.items} lista=${hecha} fallo=${(id) => faltan.some((f) => f.id === id)} /><span>${T.revisar.hoja(i + 1, pl(pg.items.length, 'etiqueta', 'etiquetas'))}</span></div>`)}</div>
      ${h.libres && ultimo ? html`<div class="tarjeta rellenar"><p><b>${T.revisar.quedan(h.libres, h.hojas)}</b></p>
        <${Btn} tipo="secundario" ico="mas" onClick=${rellenar}>${T.revisar.agregar(h.libres, nombre(ultimo.id))}<//>
        <${Btn} tipo="texto" onClick=${() => ir('/imprimir')}>${T.revisar.otroProducto}<//></div>`
      : html`<p class="chico">${T.revisar.llenas}</p>`}</div>`}
    ${!h?.plan && l.length > 0 && html`<div class="grupo"><h2>${T.revisar.asi}</h2><div class="hojas"><div class="hoja"><span class="pag hueco-hoja" aria-hidden="true"></span></div></div></div>`}
    ${!prep.listo && l.length > 0 && html`<p class="chico" role="status">${T.revisar.preparandoN(listasDe(l, l.map((x) => x.id).filter(hecha)), t)}</p>`}
    ${norma.size > 0 && html`<p class="chico">${T.revisar.normaBoton(norma.size)}</p>`}
    <${Btn} ico="imp" deshabilitado=${!listo || !t} onClick=${imprimir}><span class="dos-lineas"><span>${norma.size ? T.revisar.imprimirIgual : tel ? T.revisar.imprimirTel : T.revisar.imprimirPc}</span>
      ${h?.hojas > 0 && html`<small>${`${pl(h.hojas, 'hoja', 'hojas')} carta`}</small>`}</span><//>
    <${Btn} tipo="secundario" ico=${tel ? 'compartir' : 'guardar'} deshabilitado=${!listoPdf || !t} alDeshabilitado=${() => listo && avisar(T.revisar.sinPdf)} onClick=${() => (tel ? compartirPdf() : guardarPdf())}>
      ${tel ? T.revisar.compartir : T.revisar.guardarPdf}<//>
  <//>`;
}

// ---- Sacar el PDF ----
let ultimoPdf = null;
async function pdfActual() {
  const l = lista();
  const { blob, plan } = await hojaPdf(l);
  ultimoPdf = { blob, hojas: plan.pages.length, etiquetas: total(l), items: l };
  return ultimoPdf;
}
const nombreArchivo = () => `Etiquetas ${new Date().toISOString().slice(0, 10)}.pdf`;
async function compartirPdf() {
  const { blob } = await pdfActual();
  const f = new File([blob], nombreArchivo(), { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: nombreArchivo() }); } catch { /* cancelado */ } return true; }
  descargar(blob);
  return false;
}
function descargar(blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombreArchivo();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
async function guardarPdf() { descargar((await pdfActual()).blob); }

async function anotar(dispositivo) {
  const x = ultimoPdf;
  if (!x) return;
  await anotarImpresion({
    fecha: new Date().toISOString(), dispositivo, etiquetas: x.etiquetas, hojas: x.hojas,
    items: x.items.map((it) => {
      const p = estado.products.get(it.id);
      const pr = p.presentations?.[indicePeso(p, it.peso)];
      return { id: it.id, nombre: p.product_name, n: it.n, peso: it.peso, variante: it.variante, ...(it.receta ? { receta: it.receta } : {}), barcode: pr?.barcode ?? null };
    }),
  });
}

/**
 * Sin wifi (14-12-2026, opción C): Chrome en Android dice el tipo de conexión (navigator.connection.type). Si dice
 * otra cosa que wifi, la hoja no llega a la impresora. Otros navegadores no lo dicen: entonces no se avisa.
 */
function useSinWifi() {
  const c = navigator.connection;
  const leer = () => Boolean(c?.type) && !['wifi', 'ethernet', 'unknown'].includes(c.type);
  const [sin, setSin] = useState(leer());
  useEffect(() => {
    if (!c?.addEventListener) return undefined;
    const f = () => setSin(leer());
    c.addEventListener('change', f);
    return () => c.removeEventListener('change', f);
  }, []);
  return sin;
}

export function Telefono() {
  const [ocupado, setOcupado] = useState(false);
  const sinWifi = useSinWifi();
  const avisado = useRef(false);
  const notaWifi = useRef(null);
  const abrir = async () => {
    // Sin wifi: el primer toque solo avisa (la nota queda arriba); el segundo abre igual la ventana
    if (sinWifi && !avisado.current) {
      avisado.current = true;
      notaWifi.current?.scrollIntoView({ block: 'center' });
      avisar(T.telefono.sinWifiBarra);
      return;
    }
    setOcupado(true);
    try {
      const l = lista();
      const hojas = await imprimirPagina(l);
      ultimoPdf = { blob: null, hojas, etiquetas: total(l), items: l };   // para anotar (no hace falta el PDF)
      await anotar('telefono');
      await guardarSeleccion({});   // la lista vuelve a cero; «Repetir la última impresión» la trae (18-11-2026)
      ir('/imprimir/listo');
    } catch {
      avisar(T.telefono.error);
    } finally { setOcupado(false); }
  };
  const alPc = async () => {
    const l = lista();
    const h = await planHojas(l);
    await agregarParaImprimir({ id: `t${Date.now()}`, fecha: new Date().toISOString(), items: l, etiquetas: total(l), hojas: h.hojas });
    avisar(T.telefono.mandadoPc);
  };
  return html`<${Pantalla} sec="imprimir" titulo=${T.telefono.titulo}
    cab=${html`<${Cab} volver="/imprimir/revisar" etiquetaVolver="Volver a Revisa antes de imprimir" donde=${T.revisar.titulo} />`}>
    ${sinWifi && html`<div ref=${notaWifi} class="nota" role="alert"><${Ico} n="alerta" /><span class="tx">${T.telefono.sinWifi}</span></div>`}
    <p>${T.telefono.papel}</p>
    <p>${T.telefono.elige}</p>
    <dl class="tarjeta ajustes">${T.telefono.ajustes.map(([k, v, n]) => html`<div class="ajuste" key=${k}><dt>${k}</dt><dd>${v}</dd>
      ${n && html`<p class="chico" style="flex-basis:100%">${n}</p>`}</div>`)}</dl>
    <p class="chico">${T.telefono.nota}</p>
    <details class="tarjeta"><summary><span>${T.telefono.noApareceT}</span><${Ico} n="sig" /></summary>
      <div class="dentro pila"><p>${T.telefono.noApareceD}</p><${GuiaTelefono} id="guia-tel" /></div>
    </details>
    <${Btn} ico="imp" deshabilitado=${ocupado} onClick=${abrir}>${T.telefono.abrir}<//>
    <${Btn} tipo="texto" onClick=${alPc}>${T.telefono.alPc}<//>
  <//>`;
}

/**
 * Teléfono: abre la ventana de imprimir del sistema con las hojas como página (18-11-2026; con el complemento de Epson
 * deja elegir la calidad, que la app de Epson no daba con papel normal). Las hojas van en una sombra (shadow DOM) para
 * que los estilos de la app (p. ej. box-sizing) no cambien las etiquetas, y quedan fuera de la vista hasta la próxima
 * impresión: Android vuelve a pedir las páginas si se cambia algo en la ventana. Devuelve cuántas hojas son.
 */
let hojaAnterior = [];
async function imprimirPagina(l) {
  const { plan, etiquetas } = await hojaPagina(l);
  await imprimirSecciones({ paper: plan.paper, css: sheetCss(plan), html: sheetSections(plan, etiquetas) });
  return plan.pages.length;
}

/** Abre la ventana de imprimir con estas páginas (también la hoja de prueba de color, 14-12-2026). */
export async function imprimirSecciones({ paper, css, html: secciones }) {
  hojaAnterior.forEach((e) => e.remove());
  const host = document.createElement('div');
  host.className = 'imprimir-hoja';
  host.setAttribute('aria-hidden', 'true');
  const sombra = host.attachShadow({ mode: 'open' });
  sombra.innerHTML = `<style>:host{all:initial;display:block}${css}</style>${secciones}`;
  const pagina = document.createElement('style');   // @page solo vale en el documento, no dentro de la sombra
  pagina.textContent = `@media print{@page{size:${paper.width}mm ${paper.height}mm;margin:0}`
    + 'html,body{height:auto !important;background:#FFFFFF !important}}';
  document.head.appendChild(pagina);
  document.body.appendChild(host);
  hojaAnterior = [host, pagina];
  await Promise.all(LABEL_FONTS.map((f) => document.fonts.load(f).catch(() => null)));
  await Promise.all([...sombra.querySelectorAll('img')].map((i) => i.decode().catch(() => null)));
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.print();
}

export function Pc() {
  const [ocupado, setOcupado] = useState(false);
  const abrir = async () => {
    setOcupado(true);
    try {
      const l = lista();
      if (await conPdf(l)) {
        const { blob } = await pdfActual();
        await imprimirEnVentana(blob);
      } else {   // con alguna etiqueta de respaldo no hay PDF: la hoja se imprime como página, igual que en el teléfono
        const hojas = await imprimirPagina(l);
        ultimoPdf = { blob: null, hojas, etiquetas: total(l), items: l };
      }
      await anotar('pc');
      if (trabajoActual) { await quitarParaImprimir(trabajoActual); trabajoActual = null; }
      await guardarSeleccion({});   // la lista vuelve a cero; «Repetir la última impresión» la trae (18-11-2026)
      ir('/imprimir/listo');
    } finally { setOcupado(false); }
  };
  return html`<${Pantalla} sec="imprimir" titulo=${T.pc.titulo}
    cab=${html`<${Cab} volver="/imprimir/revisar" etiquetaVolver="Volver a Revisa antes de imprimir" donde=${T.revisar.titulo} />`}>
    <p>${T.pc.papel}</p>
    <p>${T.pc.elige}</p>
    <dl class="tarjeta ajustes"><div class="ajuste"><dt>${T.pc.impresora}</dt><dd>${T.pc.impresoraV}</dd></div></dl>
    <p class="chico">${T.pc.nota}</p>
    <details class="tarjeta"><summary><span>${T.pc.ajustesT}</span><${Ico} n="sig" /></summary>
      <dl class="ajustes dentro">${T.pc.ajustes.map(([k, v, n]) => html`<div class="ajuste"><dt>${k}</dt><dd>${v}</dd>
        ${n && html`<p class="chico" style="flex-basis:100%">${n}</p>`}</div>`)}</dl>
    </details>
    <${Btn} ico="imp" deshabilitado=${ocupado} onClick=${abrir}>${T.pc.abrir}<//>
    <${Btn} tipo="texto" onClick=${async () => ((await conPdf(lista())) ? guardarPdf() : avisar(T.revisar.sinPdf))}>${T.pc.guardar}<//>
  <//>`;
}

/**
 * Abre la ventana de imprimir del navegador con el PDF (en un marco oculto). El marco y su dirección quedan hasta la
 * próxima impresión: la ventana de imprimir de Chrome sigue leyendo el PDF mientras está abierta, y no avisa cuando se
 * cierra (18-11-2026: al quitar el marco al segundo, la vista previa decía «Error al obtener la vista previa»).
 */
let marcoAnterior = null;
function imprimirEnVentana(blob) {
  return new Promise((ok) => {
    if (marcoAnterior) { marcoAnterior.f.remove(); URL.revokeObjectURL(marcoAnterior.url); marcoAnterior = null; }
    const url = URL.createObjectURL(blob);
    const f = document.createElement('iframe');
    f.className = 'imprimir-pdf';
    f.setAttribute('aria-hidden', 'true');
    f.tabIndex = -1;
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    f.src = url;
    marcoAnterior = { f, url };
    f.onload = () => {
      setTimeout(() => {
        try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(url, '_blank'); }
        ok();
      }, 500);
    };
    document.body.appendChild(f);
  });
}

export function Listo() {
  useAlmacen();
  const r = estado.impresiones[estado.impresiones.length - 1];
  const tel = esTelefono();
  const otras = async () => { await guardarSeleccion({}); ir('/imprimir'); };
  const deNuevo = async () => { if (r) await guardarSeleccion(seleccionDe(r.items)); ir(tel ? '/imprimir/telefono' : '/imprimir/pc'); };
  return html`<${Pantalla} sec="imprimir">
    <div class="gran-ico"><${Ico} n="check" /></div>
    <h1>${T.listo.titulo}</h1>
    ${r && html`<p>${tel ? T.listo.tel(r.hojas) : T.listo.pc(r.hojas)}</p>
      <p class="chico">${T.listo.anotado(pl(r.etiquetas, 'etiqueta', 'etiquetas'), fecha(r.fecha))}</p>`}
    <${Btn} onClick=${otras}>${T.listo.otras}<//>
    <${Btn} tipo="secundario" ico="imp" onClick=${deNuevo}>${T.listo.deNuevo}<//>
    <${Btn} tipo="texto" onClick=${() => ir('/imprimir/ayuda')}>${T.listo.salieronMal}<//>
  <//>`;
}

export function Ayuda() {
  const A = T.ayuda;
  return html`<${Pantalla} sec="imprimir" titulo=${A.titulo} cab=${html`<${Cab} volver="/imprimir/listo" donde=${T.listo.titulo} />`}>
    <div class="tarjeta"><h2>${A.wifiT}</h2><p>${esTelefono() ? A.wifiTelD : A.wifiPcD}</p></div>
    ${esTelefono() && html`<div class="tarjeta"><h2>${A.noApareceT}</h2><p>${A.noApareceD}</p>
      <${Btn} tipo="secundario" onClick=${() => ir('/imprimir/preparar/ayuda')}>${A.preparar}<//></div>`}
    ${[[A.chicasT, A.chicasD], [A.oscurasT, esTelefono() ? A.oscurasTelD : A.oscurasD], [A.corridasT, A.corridasD]].map(([t, d]) => html`<div class="tarjeta" key=${t}><h2>${t}</h2><p>${d}</p></div>`)}
  <//>`;
}
