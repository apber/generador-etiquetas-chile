// «Enviar a <marca>» (24-12-2026): solo en la app dev (y en la local), desde Productos. Compara lo que hay aquí con lo que
// publicó la app de la empresa y deja en camino lo elegido (envios.js). Vienen marcados los que allá solo suman, salvo los
// que se cambiaron en esta copia, que puede ser una prueba.
import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Btn, Cab, Ico, Info, Nota, avisar, fecha, hora } from '../ui.js';
import { Pantalla } from '../marco.js';
import { comparar, conIngredientes, enviar, cancelarEnvios } from '../envios.js';

const E = T.envios;
const GRUPOS = ['sinDatos', 'sinSaber', 'distintos', 'nuevos', 'logos'];
const deEntrada = (f) => ['sinDatos', 'sinSaber', 'logos'].includes(f.grupo) && !f.otroNombre && !f.editado;

/** Qué conviene saber de una fila antes de marcarla. */
function detalles(f) {
  // El nombre va aparte, y la fuente de los datos cambia casi siempre junto con ellos: se dice solo si no hay nada más
  const datos = f.cambios.filter((c) => c !== 'name');
  const partes = datos.length > 1 ? datos.filter((c) => c !== 'other') : datos;
  return [f.otroNombre && E.otroNombre(f.otroNombre), f.sinDatos && E.sinDatosAqui,
    partes.length > 0 && (f.grupo === 'distintos' || f.sinDatos) && E.cambia(partes.map((c) => E.parte[c]))].filter(Boolean);
}

function Grupo({ grupo, filas, elegidas, van, onElegir }) {
  if (!filas.length) return null;
  const todas = filas.every((f) => elegidas.has(f.ruta));
  const poner = (rutas, si) => { const s = new Set(elegidas); for (const r of rutas) if (si) s.add(r); else s.delete(r); onElegir(s); };
  return html`<section class="grupo"><div class="elegidas"><h2>${E.grupo[grupo]} (${filas.length})</h2>
      ${filas.length > 1 && html`<${Btn} tipo="texto" onClick=${() => poner(filas.map((f) => f.ruta), !todas)}>${todas ? E.desmarcar : E.marcar}<//>`}</div>
    <div class="tarjeta lista">${filas.map((f) => {
      const conMezcla = van.has(f.ruta) && !elegidas.has(f.ruta);
      return html`<label class="opcion" key=${f.ruta}><input type="checkbox" checked=${van.has(f.ruta)} disabled=${conMezcla} onChange=${(e) => poner([f.ruta], e.target.checked)} />
        <span class="tx"><span class="n">${f.nombre}</span>${detalles(f).map((d) => html`<span class="d">${d}</span>`)}
          ${conMezcla && html`<span class="d">${E.conMezcla}</span>`}
          ${[f.editado && E.editado, f.editadoAlla && E.editadoAlla].filter(Boolean).map((x) => html`<span class="d ojo"><${Ico} n="excl" />${x}</span>`)}</span></label>`;
    })}</div></section>`;
}

function EnCamino({ envios, onCancelar }) {
  if (!envios.length) return null;
  return html`<details class="tarjeta"><summary><span>${E.enCamino(envios.length)}</span><${Ico} n="sig" /></summary>
    <div class="dentro pila"><p class="chico">${E.enCaminoD}</p>
      <ul>${envios.map((e) => html`<li class="pedido" key=${e.ruta}><span class="tx"><b>${e.nombre}</b></span>
        <${Btn} tipo="secundario" chico aria-label=${E.cancelarAria(e.nombre)} onClick=${() => onCancelar([e])}>${E.cancelar}<//></li>`)}</ul>
      ${envios.length > 1 && html`<${Btn} tipo="secundario" onClick=${() => onCancelar(envios)}>${E.cancelarTodos}<//>`}</div></details>`;
}

export function Enviar() {
  const [r, setR] = useState(null);                  // lo de comparar(), o { error }; null mientras se pregunta
  const [elegidas, setElegidas] = useState(new Set());
  const [avance, setAvance] = useState(null);        // { va, de } mientras se envía
  const preguntar = () => {
    setR(null);
    comparar().then((x) => { setElegidas(new Set((x.filas ?? []).filter(deEntrada).map((f) => f.ruta))); setR(x); }).catch((error) => setR({ error }));
  };
  useEffect(preguntar, []);
  const enCamino = r?.envios ?? [];
  const filas = (r?.filas ?? []).filter((f) => !enCamino.some((e) => e.ruta === f.ruta));
  const lista = conIngredientes(filas, elegidas);
  const van = new Set(lista.map((f) => f.ruta));
  const mandar = async () => {
    const nuevos = [];
    try {
      for (const f of lista) { setAvance({ va: nuevos.length + 1, de: lista.length }); nuevos.push(await enviar(f)); }
      avisar(E.enviados(nuevos.length));
    } catch { avisar(E.noSePudo(nuevos.length)); }
    setR((x) => ({ ...x, envios: [...x.envios, ...nuevos] }));
    setAvance(null);
  };
  const cancelar = async (envios) => {
    const rutas = envios.map((e) => e.ruta);
    try { await cancelarEnvios(rutas); } catch { avisar(E.noSeCancelo); return; }
    setR((x) => ({ ...x, envios: x.envios.filter((e) => !rutas.includes(e.ruta)) }));
    avisar(E.cancelado);
  };
  return html`<${Pantalla} sec="productos" titulo=${E.titulo}
    cab=${html`<${Cab} volver="/productos" etiquetaVolver="Volver a Productos" donde=${T.productos.titulo} />`}
    fijo=${filas.length > 0 && html`<${Btn} deshabilitado=${!lista.length || avance} onClick=${mandar}>${avance ? E.enviando(avance.va, avance.de) : E.enviar(lista.length)}<//>`}>
    <p>${E.d}</p>
    ${!r && html`<p role="status">${E.preguntando}</p>`}
    ${r?.error && html`<${Nota} accion=${T.comun.reintentar} onAccion=${preguntar}>${E.noResponde}<//>`}
    ${r?.disponible === false && html`<${Nota}>${E.sinEspacio}<//>`}
    ${r?.disponible && (r.alla ? html`<p class="chico">${E.abierta(r.alla.abierta, `${fecha(r.alla.fecha)}, ${hora(r.alla.fecha)}`)}</p>` : html`<${Info}>${E.sinSaber}<//>`)}
    <${EnCamino} envios=${enCamino} onCancelar=${cancelar} />
    ${GRUPOS.map((g) => html`<${Grupo} key=${g} grupo=${g} filas=${filas.filter((f) => f.grupo === g)} elegidas=${elegidas} van=${van} onElegir=${setElegidas} />`)}
    ${r?.disponible && !filas.length && !enCamino.length && html`<p>${E.nada}</p>`}
    ${r?.iguales > 0 && html`<p class="chico">${E.iguales(r.iguales)}</p>`}
  <//>`;
}
