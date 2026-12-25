// «Cargar fichas» (25-12-2026): solo en la app dev (y en la local), desde Ajustes. Se elige un .zip con fichas de productos,
// se ve qué trae y se guarda lo elegido (cargar-fichas.js). Viene todo marcado, salvo lo que haría perder datos de aquí.
import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Btn, BtnZip, Cab, Detalle, Nota, avisar, ir } from '../ui.js';
import { Pantalla } from '../marco.js';
import { useAlmacen } from '../datos/almacen.js';
import { GrupoCasillas, queCambia } from '../casillas.js';
import { abrirZip, compararFichas, guardarFichas } from '../cargar-fichas.js';

const C = T.cargar;
const GRUPOS = ['sinDatos', 'distintos', 'nuevos'];
/** ¿Aquí tiene datos y en el archivo no? */
const seVacia = (f) => f.sinDatos && f.grupo === 'distintos';
const conDetalles = (f) => ({ ...f,
  detalles: [f.otroNombre && C.otroNombre(f.otroNombre), f.sinDatos && !seVacia(f) && C.sinDatosArchivo, (f.grupo === 'distintos' || f.sinDatos) && queCambia(f.cambios)].filter(Boolean),
  ojo: [seVacia(f) ? C.seVacia : f.editado && C.editado].filter(Boolean) });

export function Cargar() {
  const { version } = useAlmacen();
  const [zip, setZip] = useState(null);              // lo de abrirZip(), { leyendo } o { error }
  const [r, setR] = useState(null);                  // lo de compararFichas(), al día con lo que hay aquí
  const [elegidas, setElegidas] = useState(null);    // rutas; null hasta la primera comparación
  const [ocupado, setOcupado] = useState(false);
  const abrir = async (archivo) => {
    setR(null); setElegidas(null); setZip({ leyendo: true });
    try {
      const z = await abrirZip(archivo);
      setZip(z.fichas.length || z.malas.length ? z : { error: C.sinFichas });
    } catch { setZip({ error: C.malo }); }
  };
  useEffect(() => {
    if (!zip?.fichas) return undefined;
    let vivo = true;
    compararFichas(zip.fichas).then((x) => {
      if (!vivo) return;
      setR(x);
      setElegidas((antes) => antes ?? new Set(x.filas.filter((f) => !f.editado && !seVacia(f)).map((f) => f.ruta)));
    });
    return () => { vivo = false; };
  }, [zip, version]);

  const filas = r?.filas ?? [];
  const lista = filas.filter((f) => elegidas?.has(f.ruta));
  const guardar = async () => {
    setOcupado(true);
    try { avisar(C.cargadas(lista.length), await guardarFichas(lista)); } finally { setOcupado(false); }
  };
  const fijo = !zip || zip.error ? html`<${BtnZip} onArchivo=${abrir}>${C.elegir}<//>`
    : filas.length ? html`<${Btn} deshabilitado=${!lista.length || ocupado} onClick=${guardar}>${ocupado ? C.cargando : C.cargar(lista.length)}<//>`
      : r?.iguales ? html`<${Btn} onClick=${() => ir('/enviar')}>${T.envios.titulo}<//>` : null;
  return html`<${Pantalla} sec="ajustes" titulo=${C.titulo} fijo=${fijo}
    cab=${html`<${Cab} volver="/ajustes" etiquetaVolver="Volver a Ajustes" donde=${T.ajustes.titulo} />`}>
    ${!zip?.fichas && html`<p>${C.d}</p>`}
    ${zip?.error && html`<div class="nota" role="alert"><span class="tx">${zip.error}</span></div>`}
    ${zip?.leyendo && html`<p role="status">${C.leyendo}</p>`}
    ${zip?.fichas && html`<div class="archivo"><p role="status">${C.trae(zip.nombre, zip.fichas.length)}</p><${BtnZip} tipo="secundario" chico deshabilitado=${ocupado} onArchivo=${abrir}>${C.otro}<//></div>`}
    ${zip?.malas?.length > 0 && html`<div><${Nota}>${C.malas(zip.malas.length)}<//>
      <${Detalle}>${zip.malas.map((m) => `${m.nombre}: ${C.motivo[m.motivo]}${m.detalle ? ` (${m.detalle})` : ''}`).join(' · ')}<//></div>`}
    ${GRUPOS.map((g) => html`<${GrupoCasillas} key=${g} titulo=${C.grupo[g]} filas=${filas.filter((f) => f.grupo === g).map(conDetalles)} elegidas=${elegidas} onElegir=${setElegidas} />`)}
    ${r && !filas.length && r.iguales > 0 && html`<p>${C.listo}</p>`}
    ${filas.length > 0 && r.iguales > 0 && html`<p class="chico">${C.iguales(r.iguales)}</p>`}
    ${zip?.otros > 0 && html`<p class="chico">${C.otros(zip.otros)}</p>`}
  <//>`;
}
