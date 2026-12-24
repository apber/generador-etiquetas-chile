// Productos: lista, ficha, la etiqueta, «Qué lleva la etiqueta», sellos, eliminar y cambiar nombre (ronda 3 y 4b).
import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Cab, Btn, Fila, Nota, Info, Interruptor, Ico, ir, avisar, fecha, gramos } from '../ui.js';
import { Pantalla } from '../marco.js';
import { estado, useAlmacen, guardarProducto, eliminarProducto, leerArchivo } from '../datos/almacen.js';
import { esDev } from '../config.js';
import { avisos, avisosTexto, datosBase, estadosPendientes, deInternet, dePlanta, noDice } from '../productos-info.js';
import { ListaProductos } from './lista.js';
import { codigos } from './ajustes.js';
import { conAro, libres } from '../colores.js';
import { tableExemption } from '../../../src/label-data.js';
import { nombreColor } from '../colores.js';
import { vistaPrevia, partes } from '../etiquetas.js';
import { VistaEtiqueta } from '../vista-etiqueta.js';
import { textoAviso } from '../avisos.js';
import { agregarAImprimir } from './imprimir.js';
import { vieneDeImprimir, IrAImprimir } from '../vuelta.js';
import { textoReceta } from './receta.js';
import { nombreLinea, AvisoTexto } from './datos.js';
import { limpio, conEseNombre, conOtroNombre } from '../nombres.js';

const nombre = (id) => estado.products.get(id)?.product_name ?? id;
const hoy = () => new Date().toISOString().slice(0, 10);
const num = (v) => String(v).replace('.', ',');

export function Lista() {
  useAlmacen();
  const c = codigos();
  const fila = (p, revisar) => html`<div class="prod-fila"><button type="button" class="prod-btn" onClick=${() => ir(`/productos/${p.id}`)}>
    <span class="muestra" style=${p.ring_color ? `background:${p.ring_color}` : ''} aria-hidden="true"></span><span class="n">${p.product_name}</span><${Ico} n="sig" /></button>${revisar}</div>`;
  const filaComp = (p) => html`<div class="prod-fila"><button type="button" class="prod-btn" onClick=${() => ir(`/productos/${p.id}`)}>
    <span class="n">${p.product_name}</span><${Ico} n="sig" /></button></div>`;
  return html`<${Pantalla} sec="productos" raiz titulo=${T.productos.titulo}
    flota=${{ ico: 'mas', texto: T.productos.agregar, onClick: () => ir('/nuevo') }}>
    <div class="tarjeta lista">
      <${Fila} primera n=${T.ajustes.codigos} d=${T.ajustes.codigosD(c.total, c.asignados.length, c.libres.length)} onClick=${() => ir('/codigos')} />
      <${Fila} n=${T.ajustes.colores} d=${T.ajustes.coloresD(conAro().filter((p) => p.ring_color).length, libres().length)} onClick=${() => ir('/colores')} />
      ${esDev() && html`<${Fila} n=${T.envios.titulo} d=${T.envios.filaD} onClick=${() => ir('/enviar')} />`}
    </div>
    <${ListaProductos} seccion="productos" conResumen fila=${fila} filaComponente=${filaComp}
      vacio=${html`<div class="tarjeta"><h2>${T.productos.vacia}</h2><p>${T.productos.vaciaD}</p></div>`} />
  <//>`;
}

/** Carga la vista previa (con su error y su espera). */
function usePrevia(id, pedido) {
  const [v, setV] = useState(null);
  const clave = JSON.stringify([id, pedido, estado.version]);
  useEffect(() => {
    let vivo = true;
    setV(null);
    vistaPrevia(id, pedido).then((r) => vivo && setV(r)).catch((e) => vivo && setV({ error: e }));
    return () => { vivo = false; };
  }, [clave]);
  return v;
}

/** Primer aviso del producto, con su acción. */
function AvisoProducto({ id }) {
  const p = estado.products.get(id);
  if (dePlanta(p)) return html`<${Nota} accion=${T.avisos.revisar} onAccion=${() => ir(`/productos/${id}/datos`)}>${T.lista.planta(p.composition.ingredients)}<//>`;
  const e = estadosPendientes(id);
  if (e.dudosos.length || e.porConfirmar.length) {
    return html`<${Nota} accion=${T.avisos.revisar} onAccion=${() => ir(`/productos/${id}/datos`)}>${T.avisos.leidos(e.dudosos.length, e.porConfirmar.length)}<//>`;
  }
  const a = avisos(id)[0];
  const nd = noDice(id);
  if (!a) return nd.map((c) => html`<${Nota} key=${c} accion=${T.lista.cambiar} onAccion=${() => ir(`/productos/${id}/editar/${c}`)}>${T.lista.noDice(nombreLinea(c))}<//>`);
  const t = textoAviso(a);
  const comp = a.params?.component;
  return html`<${Nota} accion=${t.accion} onAccion=${() => ir(`/productos/${estado.products.has(comp) ? comp : id}/datos`)}>${t.texto}<//>`;
}

/** Muestra del color del aro (con su nombre para el lector de pantalla). */
export const Muestra = ({ color }) => (color ? html`<span class="muestra" style=${`background:${color}`} role="img" aria-label=${nombreColor(color)}></span>` : null);

/**
 * Arriba en la ficha de un producto que todavía no tiene sus datos (23-12-2026): qué pasa con su etiqueta y cómo
 * completarla. El resto de la ficha es la de siempre: la etiqueta se ve y se imprime con lo que haya.
 */
function SinDatos({ p }) {
  const mezcla = p.type === 'mix';
  const pedido = estado.pedidos.has(p.id);
  return html`<div class="grupo"><p><span class="et du"><${Ico} n="excl" />${T.ficha.pendienteT}</span></p>
      <p>${mezcla ? T.ficha.pendienteMezcla : T.ficha.pendienteD}</p>${pedido && html`<p>${T.internet.pedido}</p>`}</div>
    ${mezcla ? html`<${Btn} tipo="secundario" onClick=${() => ir(`/productos/${p.id}/receta`)}>${T.lista.armarReceta}<//>`
      : html`<${Btn} tipo="secundario" ico="camara" onClick=${() => ir(`/productos/${p.id}/fotos/nuevas`)}>${T.ficha.sacarFotos}<//>`}
    ${!mezcla && !pedido && !p.nutrition_exempt && html`<${Btn} tipo="secundario" onClick=${() => ir(`/productos/${p.id}/internet`)}>${T.lista.rellenar}<//>`}`;
}

export function Ficha({ id }) {
  useAlmacen();
  const p = estado.products.get(id);
  const v = usePrevia(id, {});
  const [fotos, setFotos] = useState(null);
  useEffect(() => { leerArchivo(`fotos/${id}/indice.json`).then((x) => setFotos(x ?? [])); }, [id, estado.version]);
  if (!p) return html`<${NoEsta} />`;
  const sinDatos = p.status === 'pending';
  const inactivo = p.status === 'inactive';
  const internet = deInternet(id);
  const leidos = (p.sources ?? []).some((s) => ['label_photo', 'web_capture', 'technical_sheet'].includes(s.kind));
  const [texto] = avisosTexto(id);
  const codigoD = (p.presentations ?? []).map((x) => `${gramos(x.net_weight_g)}: ${x.barcode ?? T.ficha.sinCodigo}`).join(' · ');
  return html`<${Pantalla} sec="productos" titulo=${p.product_name}
    cab=${html`<${Cab} volver="/productos" etiquetaVolver="Volver a Productos" donde=${T.productos.titulo} />`}
    fijo=${vieneDeImprimir() ? html`<${IrAImprimir} />` : html`<${Btn} onClick=${() => agregarAImprimir(id)}><span class="fila-ico"><${Ico} n="imp" />${T.ficha.imprimir}</span><//>`}>
    ${texto && html`<${AvisoTexto} id=${id} aviso=${texto} />`}
    ${internet && html`<div class="grupo"><p><span class="et du"><${Ico} n="excl" />${T.ficha.internetT}</span></p><p>${T.ficha.internetD}</p></div>`}
    ${sinDatos ? html`<${SinDatos} p=${p} />` : !texto && html`<${AvisoProducto} id=${id} />`}
    <button type="button" class="previa" aria-label=${T.ficha.verCompleta} onClick=${() => ir(`/productos/${id}/etiqueta`)}>
      ${v?.html ? html`<${VistaEtiqueta} vista=${v} zona="frente" alt=${T.ficha.previaAlt(p.product_name)} />`
      : html`<p class="chico" style="padding:16px">${v?.incompleta || v?.error ? T.ficha.sinDatos : T.comun.cargando}</p>`}</button>
    <${Btn} tipo="secundario" onClick=${() => ir(`/productos/${id}/etiqueta`)}>${T.ficha.verCompleta}<//>
    ${internet && html`<${Btn} tipo="secundario" ico="camara" onClick=${() => ir(`/productos/${id}/fotos/nuevas`)}>${T.ficha.sacarFotos}<//>`}
    <div class="tarjeta lista">
      <${Fila} primera n=${T.ficha.datos} d=${internet ? T.ficha.datosInternetD : sinDatos ? (p.type === 'mix' ? T.ficha.datosMezclaD : T.ficha.datosEscribirD) : leidos ? T.ficha.datosD : T.ficha.datosOtroD} onClick=${() => ir(`/productos/${id}/datos`)} />
      ${p.type === 'mix' && html`<${Fila} n=${T.ficha.receta} d=${textoReceta(p.recipe) || T.ficha.sinReceta} onClick=${() => ir(`/productos/${id}/receta`)} />`}
      ${!inactivo && html`<${Fila} n=${T.ficha.lleva} d=${T.ficha.llevaD} onClick=${() => ir(`/productos/${id}/lleva`)} />`}
      ${!inactivo && html`<${Fila} n=${T.ficha.color} d=${p.ring_color ? nombreColor(p.ring_color) : T.colores.sinColor} marca=${html`<${Muestra} color=${p.ring_color} />`} onClick=${() => ir(`/productos/${id}/color`)} />`}
      ${!inactivo && html`<${Fila} n=${T.ficha.codigo} d=${codigoD} onClick=${() => ir(`/productos/${id}/codigo`)} />`}
      <${Fila} n=${T.ficha.fotos} d=${T.ficha.fotosD(fotos?.length ?? 0, fotos?.[0]?.fecha && fecha(fotos[0].fecha))} onClick=${() => ir(`/productos/${id}/fotos`)} />
      <${Fila} n=${T.ficha.cambiarNombre} onClick=${() => ir(`/productos/${id}/nombre`)} />
    </div>
    <${Btn} tipo="peligro" onClick=${() => ir(`/productos/${id}/eliminar`)}>${T.ficha.eliminar}<//>
  <//>`;
}

export function NoEsta() {
  return html`<${Pantalla} sec="productos" titulo="Este producto ya no está" cab=${html`<${Cab} volver="/productos" donde=${T.productos.titulo} />`}>
    <${Btn} onClick=${() => ir('/productos')}>${T.productos.titulo}<//><//>`;
}

export function Etiqueta({ id }) {
  useAlmacen();
  const p = estado.products.get(id);
  const v = usePrevia(id, {});
  if (!p) return html`<${NoEsta} />`;
  const d = datosBase(id);
  const sinDatos = p.status === 'pending';
  const sinLinea = avisos(id).find((a) => a.code === 'missing_may_contain' || a.code === 'missing_origin');
  return html`<${Pantalla} sec="productos" titulo=${T.etiqueta.titulo}
    cab=${html`<${Cab} volver=${`/productos/${id}`} etiquetaVolver="Volver al producto" donde=${p.product_name} />`}>
    ${sinDatos && html`<${Nota}>${p.type === 'mix' ? T.lista.sinDatosMezcla : T.ficha.pendienteCorto}<//>`}
    ${sinLinea && html`<${Nota} accion=${T.avisos.completar} onAccion=${() => ir(`/productos/${id}/datos`)}>${T.etiqueta.sinLinea(sinLinea.code === 'missing_origin' ? 'Origen' : 'Puede contener')}<//>`}
    ${!v && html`<p class="chico">${T.comun.cargando}</p>`}
    ${(v?.incompleta || v?.error) && html`<${Nota}>${T.ficha.sinDatos}<//>`}
    ${v?.html && html`<div class="grupo"><h2>${T.etiqueta.frente}</h2><div class="previa"><${VistaEtiqueta} vista=${v} zona="frente" alt=${T.ficha.previaAlt(p.product_name)} /></div></div>
      <div class="grupo"><h2>${T.etiqueta.reverso}</h2><div class="previa"><${VistaEtiqueta} vista=${v} zona="reverso" alt=${`Reverso de la etiqueta de ${p.product_name}`} /></div></div>
      <${Btn} tipo="secundario" onClick=${() => ir(`/productos/${id}/grande`)}>${T.etiqueta.enGrande}<//>
      ${d.front && html`<p class="chico">${T.etiqueta.pesoNota(gramos(d.front.netWeight.g))}</p>`}
      ${!v.guardada && html`<p class="chico">${T.etiqueta.noGuardada}</p>`}`}
  <//>`;
}

export function Grande({ id }) {
  const p = estado.products.get(id);
  const v = usePrevia(id, {});
  if (!p) return html`<${NoEsta} />`;
  const [uno, dos] = v?.result?.split ? T.etiqueta.columnas(Boolean(v.datos.barcode)) : T.etiqueta.mitades;
  return html`<${Pantalla} sec="productos" titulo=${T.etiqueta.reverso}
    cab=${html`<${Cab} volver=${`/productos/${id}/etiqueta`} donde=${p.product_name} />`}>
    ${v?.html ? html`<div class="grupo"><h2>${uno}</h2><div class="previa"><${VistaEtiqueta} vista=${v} zona="mitad1" alt=${uno} /></div></div>
      <div class="grupo"><h2>${dos}</h2><div class="previa"><${VistaEtiqueta} vista=${v} zona="mitad2" alt=${dos} /></div></div>`
    : html`<p class="chico">${T.comun.cargando}</p>`}<//>`;
}

// ---- Qué lleva la etiqueta ----
const SELLO_TXT = {
  energy: (v) => `tiene ${num(v)} kcal en 100 g`, sugars: (v) => `tiene ${num(v)} g de azúcares en 100 g`,
  saturated_fat: (v) => `tiene ${num(v)} g de grasas saturadas en 100 g`, sodium: (v) => `tiene ${num(v)} mg de sodio en 100 g`,
};
export const motivoSello = (ev) => SELLO_TXT[ev.id](ev.declared ?? ev.raw);
const quitadoEl = (p, s) => p.confirmed_alerts?.find((a) => a.alert === `remove_seal:${s}` && a.decision === 'remove_seal');

export function Lleva({ id }) {
  useAlmacen();
  const p = estado.products.get(id);
  if (!p) return html`<${NoEsta} />`;
  const d = datosBase(id);
  const due = d.seals?.evaluation?.filter((e) => e.due) ?? [];
  const pt = partes(p);
  const quitados = due.filter((e) => quitadoEl(p, e.id));
  const cambiar = async (clave, va) => {
    const antes = p.label_parts;
    await guardarProducto({ ...p, label_parts: { ...pt, [clave]: va } });
    const n = { highlight: T.lleva.destacado, follow_us: T.lleva.siguenos, table: T.lleva.tablaVoluntaria }[clave];
    avisar(va ? T.lleva.vuelve(n) : T.lleva.saleSin(n), () => guardarProducto({ ...estado.products.get(id), label_parts: antes }));
  };
  const hl = (p.highlight ?? []).join(' ');
  return html`<${Pantalla} sec="productos" titulo=${T.lleva.titulo}
    cab=${html`<${Cab} volver=${`/productos/${id}`} etiquetaVolver="Volver al producto" donde=${p.product_name} />`}>
    <p>${p.status === 'pending' ? T.lleva.siempreSinDatos : T.lleva.siempre}</p>
    ${quitados.length > 0 && html`<${Nota}>${T.lleva.quitaste(quitados.length)}<//>`}
    <h2>${T.lleva.sellosT}</h2>
    ${due.length ? html`<p class="chico">${T.lleva.sellosD}</p>
      <div class="tarjeta lista">${due.map((e, i) => {
        const q = quitadoEl(p, e.id);
        return html`<${Interruptor} key=${e.id} primera=${i === 0} n=${SELLO_NOMBRE[e.id]} va=${!q}
          d=${q ? T.lleva.quitado(fecha(q.date)) : T.lleva.motivo(motivoSello(e))}
          onClick=${() => ir(`/productos/${id}/sello/${e.id}`)} />`;
      })}</div>` : html`<p class="chico">${d.seals?.unknown ? T.lleva.sellosSinSaber : T.lleva.sinSellos}</p>`}
    ${p.type === 'simple' && html`<${SeccionTabla} p=${p} pt=${pt} cambiar=${cambiar} />`}
    <h2>${T.lleva.otrasT}</h2>
    <p class="chico">${T.lleva.otrasD}</p>
    <div class="tarjeta lista">
      ${hl && html`<${Interruptor} primera n=${T.lleva.destacado} d=${`«${hl}»`} va=${pt.highlight} onClick=${() => cambiar('highlight', !pt.highlight)} />`}
      <${Interruptor} primera=${!hl} n=${T.lleva.siguenos} d=${T.lleva.siguenosD} va=${pt.follow_us} onClick=${() => cambiar('follow_us', !pt.follow_us)} />
    </div>
  <//>`;
}
/**
 * Tabla nutricional de una infusión o especia (18-12-2026, RSA art. 115 b ii): sin otros ingredientes no la necesita;
 * con la tabla del proveedor puede ir igual (voluntaria) y se quita aquí. «Cambiar» dice si el producto es una de ellas.
 */
function SeccionTabla({ p, pt, cambiar }) {
  const ex = tableExemption(p);
  const L = T.lleva;
  const conTablaProv = ex?.applies && tableExemption({ ...p, label_parts: { ...pt, table: true } }).voluntary;
  return html`<h2>${L.tablaT}</h2>
    ${ex?.applies && !conTablaProv && html`<p class="chico">${L.sinTabla(L.tipo[ex.kind])} ${L.sinTablaInternet}</p>`}
    ${ex && !ex.applies && html`<p class="chico">${L.conTabla(ex.otherIngredients.map((w) => `«${w}»`).join(', '))}</p>`}
    <div class="tarjeta lista">
      ${conTablaProv && html`<${Interruptor} primera n=${L.tablaVoluntaria} d=${L.tablaVoluntariaD} va=${pt.table !== false} onClick=${() => cambiar('table', pt.table === false)} />`}
      <${Fila} primera=${!conTablaProv} n=${T.datos.tablaNut} d=${T.datos.exenta[p.nutrition_exempt ?? 'no']} onClick=${() => ir(`/productos/${p.id}/editar/nutrition_exempt`)} />
    </div>`;
}

const SELLO_NOMBRE = { energy: 'ALTO EN CALORÍAS', sugars: 'ALTO EN AZÚCARES', saturated_fat: 'ALTO EN GRASAS SATURADAS', sodium: 'ALTO EN SODIO' };

export function Sello({ id, sello }) {
  useAlmacen();
  const p = estado.products.get(id);
  if (!p) return html`<${NoEsta} />`;
  const ev = datosBase(id).seals?.evaluation?.find((e) => e.id === sello);
  if (!ev) return html`<${NoEsta} />`;
  const q = quitadoEl(p, sello);
  const nombreS = SELLO_NOMBRE[sello];
  const volver = () => ir(`/productos/${id}/lleva`);
  const quitar = async () => {
    const ca = [...(p.confirmed_alerts ?? []).filter((a) => a.alert !== `remove_seal:${sello}`),
      { alert: `remove_seal:${sello}`, decision: 'remove_seal', date: hoy(), note: 'Quitado por la usuaria en la app' }];
    await guardarProducto({ ...p, confirmed_alerts: ca });
    volver();
  };
  const poner = async () => {
    await guardarProducto({ ...p, confirmed_alerts: (p.confirmed_alerts ?? []).filter((a) => a.alert !== `remove_seal:${sello}`) });
    avisar(T.lleva.vuelve(nombreS));
    volver();
  };
  return html`<${Pantalla} sec="productos" titulo=${nombreS}
    cab=${html`<${Cab} volver=${volver} etiquetaVolver="Volver a Qué lleva la etiqueta" donde=${p.product_name} />`}>
    ${q && html`<${Nota}>${T.sello.quitadoD(fecha(q.date))}<//>`}
    <div class="grupo"><h2>${T.sello.porQue}</h2><p>${T.sello.porQueD(nombreS, motivoSello(ev))}</p></div>
    <div class="grupo"><h2>${T.sello.siQuitas}</h2><p>${T.sello.siQuitasD}</p></div>
    ${q ? html`<${Btn} onClick=${poner}>${T.sello.volver}<//>`
      : html`<${Btn} onClick=${volver}>${T.sello.dejar}<//><${Btn} tipo="peligro" onClick=${quitar}>${T.sello.quitar}<//>`}
  <//>`;
}

export function Eliminar({ id }) {
  const p = estado.products.get(id);
  if (!p) return html`<${NoEsta} />`;
  const si = async () => {
    const copia = structuredClone(p);
    await eliminarProducto(id);
    ir('/productos', { reemplazar: true });
    avisar(T.eliminar.hecho(copia.product_name), () => guardarProducto(copia));
  };
  return html`<${Pantalla} sec="productos" titulo=${T.eliminar.titulo(p.product_name)}
    cab=${html`<${Cab} volver=${`/productos/${id}`} etiquetaVolver="Volver al producto" donde=${p.product_name} />`}>
    <p>${T.eliminar.d(true)}</p><p class="chico">${T.eliminar.impresas}</p>
    <${Btn} onClick=${() => ir(`/productos/${id}`)}>${T.eliminar.no}<//>
    <${Btn} tipo="peligro" onClick=${si}>${T.eliminar.si}<//>
  <//>`;
}

/**
 * Campo «Nombre del producto» (Cambiar nombre y Agregar solo con el nombre). error: null, { vacio } o { otro }: el
 * producto que ya se llama así, con un botón para abrirlo. Intro guarda.
 */
export function CampoNombre({ valor, error, ejemplo, onCambio, onIntro }) {
  return html`<div class="campo"><label for="nombre">${T.nombre.campo}</label>
      <textarea id="nombre" rows="2" enterkeyhint="done" value=${valor} placeholder=${ejemplo} aria-describedby="nombre-ayuda" aria-invalid=${error ? 'true' : undefined}
        onInput=${(e) => onCambio(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); onIntro(); } }}></textarea>
      <span id="nombre-ayuda" class="ayuda">${T.nombre.ayuda}</span>
      ${error && html`<span class="error" role="alert">${error.otro ? T.nombre.repetido : T.nombre.vacio}</span>`}</div>
    ${error?.otro && html`<${Btn} tipo="secundario" onClick=${() => ir(`/productos/${error.otro.id}`)}>${T.nombre.abrir(error.otro.product_name)}<//>`}`;
}
/** Lo que impide usar un nombre: { vacio }, { otro } o null. */
export function errorNombre(n, sinId = null) {
  if (!n) return { vacio: true };
  const otro = conEseNombre(n, estado.products, sinId);
  return otro ? { otro } : null;
}

export function Nombre({ id }) {
  const p = estado.products.get(id);
  const [v, setV] = useState(p?.product_name ?? '');
  const [err, setErr] = useState(null);
  if (!p) return html`<${NoEsta} />`;
  const guardar = async () => {
    const n = limpio(v), mal = errorNombre(n, id);
    if (mal) { setErr(mal); return; }
    // La ficha como está guardada: los ingredientes que puso la app por el nombre de una planta se miran de nuevo
    await guardarProducto(conOtroNombre((await leerArchivo(`products/${id}.json`)) ?? p, n));
    avisar(T.nombre.hecho);
    ir(`/productos/${id}`);
  };
  return html`<${Pantalla} sec="productos" titulo=${T.nombre.titulo}
    cab=${html`<${Cab} volver=${`/productos/${id}`} etiquetaVolver="Volver al producto" donde=${p.product_name} />`}>
    <${CampoNombre} valor=${v} error=${err} onCambio=${(x) => { setV(x); setErr(null); }} onIntro=${guardar} />
    <${Btn} onClick=${guardar}>${T.nombre.guardar}<//>
  <//>`;
}

export { nombre };
