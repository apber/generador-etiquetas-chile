// Bajar el logo de la marca (24-12-2026): una tarjeta por uso, con «Compartir» y «Guardar» (en el computador, «Descargar»).
// Se llega tocando el logo de arriba o desde Ajustes. Los archivos son los de marca/descargas/ en la carpeta de datos y no
// hay que configurar nada: el uso sale de su tamaño.
import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Cab, Btn, avisar } from '../ui.js';
import { Pantalla } from '../marco.js';
import { estado, useAlmacen, leerArchivo } from '../datos/almacen.js';
import { compartirArchivo, guardarArchivo } from '../archivos.js';
import { esTelefono } from './imprimir.js';

const PX_IMPRENTA = 2000;   // desde este lado sirve para imprimir en grande (unos 17 cm a 300 ppp)

/** El archivo para cada uso: { redes, imprenta } (el más grande de los chicos y el más grande de todos; null si no hay). */
async function archivosPorUso() {
  const medidos = await Promise.all(estado.marca.descargas.map((nombre) => new Promise((ok) => {
    const i = new Image();
    i.onload = () => ok({ nombre, px: Math.max(i.naturalWidth, i.naturalHeight) });
    i.onerror = () => ok({ nombre, px: 0 });
    i.src = estado.marca.urls[nombre];
  })));
  const mayor = (sirve) => medidos.filter(({ px }) => px && sirve(px)).sort((a, b) => b.px - a.px)[0]?.nombre ?? null;
  return { redes: mayor((px) => px < PX_IMPRENTA), imprenta: mayor((px) => px >= PX_IMPRENTA) };
}

function Uso({ n, d, archivo, previa, redonda }) {
  const sacar = async (f) => f(await leerArchivo(`marca/${archivo}`), archivo.split('/').pop());
  const guardar = async () => { await sacar(guardarArchivo); avisar(T.logo.guardado); };
  const boton = (texto, ico, onClick) => html`<${Btn} tipo="secundario" ico=${ico} aria-label=${`${texto}: ${n}`} onClick=${onClick}>${texto}<//>`;
  return html`<div class="tarjeta logo-uso">
    <img class=${`logo-mini${redonda ? ' redonda' : ''}`} src=${estado.marca.urls[previa]} alt="" />
    <div class="tx"><h2>${n}</h2><p>${d}</p></div>
    <div class="fila-botones">${esTelefono() ? [boton(T.logo.compartir, 'compartir', () => sacar(compartirArchivo)), boton(T.logo.guardar, 'guardar', guardar)]
      : boton(T.logo.descargar, 'guardar', guardar)}</div></div>`;
}

export function Logo({ desde = 'ajustes' }) {
  useAlmacen();
  const archivos = estado.marca?.descargas ?? [];
  const [uso, setUso] = useState(null);
  useEffect(() => {
    let vivo = true;
    if (archivos.length) archivosPorUso().then((u) => vivo && setUso(u));
    return () => { vivo = false; };
  }, [archivos.join()]);
  // La misma imagen chica en las dos tarjetas: descomprimir la de imprenta solo para verla ocuparía ≈75 MB
  const previa = uso?.redes ?? uso?.imprenta;
  return html`<${Pantalla} sec=${desde} titulo=${T.logo.titulo} cab=${html`<${Cab} volver=${`/${desde}`} donde=${T.secciones[desde]} />`}>
    ${uso?.redes && html`<${Uso} n=${T.logo.redes} d=${T.logo.redesD} archivo=${uso.redes} previa=${previa} redonda />`}
    ${uso?.imprenta && html`<${Uso} n=${T.logo.imprenta} d=${T.logo.imprentaD} archivo=${uso.imprenta} previa=${previa} />`}
    ${(!archivos.length || (uso && !previa)) && html`<p>${T.logo.sinArchivos}</p>`}
  <//>`;
}
