// Bajar el logo de la marca (24-12-2026): una tarjeta por uso, con «Compartir» y «Guardar» (en el computador, «Descargar»).
// Se llega tocando el logo de arriba o desde Ajustes. Los archivos son los de marca/descargas/ en la carpeta de datos y no
// hay que configurar nada: el uso sale de su tamaño. Al tocar la imagen de una tarjeta se ve en grande (Visor).
import { html, useEffect, useRef, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Cab, Btn, Ico, avisar } from '../ui.js';
import { Pantalla } from '../marco.js';
import { estado, useAlmacen, leerArchivo } from '../datos/almacen.js';
import { compartirArchivo, guardarArchivo } from '../archivos.js';
import { esTelefono } from './imprimir.js';

const PX_IMPRENTA = 2000;   // desde este lado sirve para imprimir en grande (unos 17 cm a 300 ppp)
const PX_VISTA = 1600;      // para verlo en pantalla, también en grande, basta con este lado

/** Abre una imagen de la marca: { imagen, px (su lado más largo; 0 si no se pudo abrir) }. */
const abrirImagen = (nombre) => new Promise((ok) => {
  const imagen = new Image();
  imagen.onload = () => ok({ imagen, px: Math.max(imagen.naturalWidth, imagen.naturalHeight) });
  imagen.onerror = () => ok({ imagen, px: 0 });
  imagen.src = estado.marca.urls[nombre];
});

/** El archivo para cada uso: { redes, imprenta } (el más grande de los chicos y el más grande de todos; null si no hay). */
async function archivosPorUso() {
  const medidos = await Promise.all(estado.marca.descargas.map(async (nombre) => ({ nombre, px: (await abrirImagen(nombre)).px })));
  const mayor = (sirve) => medidos.filter(({ px }) => px && sirve(px)).sort((a, b) => b.px - a.px)[0]?.nombre ?? null;
  return { redes: mayor((px) => px < PX_IMPRENTA), imprenta: mayor((px) => px >= PX_IMPRENTA) };
}

/**
 * Dirección para ver un archivo en pantalla. El de imprenta se achica una sola vez (entero ocuparía ≈75 MB de memoria); la
 * copia queda con las otras direcciones de la marca, que se sueltan todas juntas al volver a cargarla.
 */
async function vistaDe(nombre) {
  const { urls } = estado.marca, copia = `vista/${nombre}`;
  if (urls[copia]) return urls[copia];
  const { imagen, px } = await abrirImagen(nombre);
  if (px <= PX_VISTA) return urls[nombre];
  const c = document.createElement('canvas');
  c.width = Math.round(imagen.naturalWidth * PX_VISTA / px);
  c.height = Math.round(imagen.naturalHeight * PX_VISTA / px);
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(imagen, 0, 0, c.width, c.height);
  const achicada = await new Promise((ok) => c.toBlob(ok));
  if (!achicada) return urls[nombre];   // sin memoria para achicarla: se muestra entera
  urls[copia] = URL.createObjectURL(achicada);
  return urls[copia];
}

/**
 * Un archivo entero, tan grande como quepa. Es una ventana del navegador (<dialog>): el foco queda adentro y al cerrar
 * vuelve a la imagen, y además de la ✕ la cierran tocar afuera, Escape y «atrás» en el teléfono.
 */
function Visor({ titulo, vista, onCerrar }) {
  const ventana = useRef(null);
  useEffect(() => { ventana.current.showModal(); }, []);
  const cerrar = () => ventana.current.close();
  return html`<dialog ref=${ventana} class="visor" aria-label=${titulo} onClose=${onCerrar} onClick=${(e) => { if (e.target === ventana.current) cerrar(); }}>
    <div class="visor-cab"><h2>${titulo}</h2><button type="button" aria-label=${T.comun.cerrar} onClick=${cerrar}><${Ico} n="cerrar" /></button></div>
    <img src=${vista} alt=${T.logo.titulo} /></dialog>`;
}

function Uso({ n, d, archivo, redonda }) {
  const [vista, setVista] = useState(null);
  const [enGrande, setEnGrande] = useState(false);
  useEffect(() => {
    let vivo = true;
    vistaDe(archivo).then((v) => vivo && setVista(v));
    return () => { vivo = false; };
  }, [estado.marca, archivo]);
  const sacar = async (f) => f(await leerArchivo(`marca/${archivo}`), archivo.split('/').pop());
  const guardar = async () => { await sacar(guardarArchivo); avisar(T.logo.guardado); };
  const boton = (texto, ico, onClick) => html`<${Btn} tipo="secundario" ico=${ico} aria-label=${`${texto}: ${n}`} onClick=${onClick}>${texto}<//>`;
  const mini = `logo-mini${redonda ? ' redonda' : ''}`;
  return html`<div class="tarjeta logo-uso">
    <button type="button" class="logo-ver" aria-label=${T.logo.ver(n)} onClick=${() => vista && setEnGrande(true)}>
      ${vista ? html`<img class=${mini} src=${vista} alt="" />` : html`<span class=${mini}></span>`}<span class="lupa"><${Ico} n="ampliar" /></span></button>
    <div class="tx"><h2>${n}</h2><p>${d}</p></div>
    <div class="fila-botones">${esTelefono() ? [boton(T.logo.compartir, 'compartir', () => sacar(compartirArchivo)), boton(T.logo.guardar, 'guardar', guardar)]
      : boton(T.logo.descargar, 'guardar', guardar)}</div></div>
    ${enGrande && html`<${Visor} titulo=${n} vista=${vista} onCerrar=${() => setEnGrande(false)} />`}`;
}

export function Logo({ desde = 'ajustes' }) {
  const { marca } = useAlmacen();
  const hay = marca?.descargas.length > 0;
  const [medidos, setMedidos] = useState(null);
  useEffect(() => {
    let vivo = true;
    if (hay) archivosPorUso().then((u) => vivo && setMedidos(u));
    return () => { vivo = false; };
  }, [marca]);
  const uso = hay ? medidos : null;
  return html`<${Pantalla} sec=${desde} titulo=${T.logo.titulo} cab=${html`<${Cab} volver=${`/${desde}`} donde=${T.secciones[desde]} />`}>
    ${uso?.redes && html`<${Uso} n=${T.logo.redes} d=${T.logo.redesD} archivo=${uso.redes} redonda />`}
    ${uso?.imprenta && html`<${Uso} n=${T.logo.imprenta} d=${T.logo.imprentaD} archivo=${uso.imprenta} />`}
    ${(!hay || (uso && !uso.redes && !uso.imprenta)) && html`<p>${T.logo.sinArchivos}</p>`}
  <//>`;
}
