// App de etiquetas: arranque y direcciones (#/…). La app abre en Imprimir (ronda 4b).
import { html, render, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { T } from '../textos.js';
import { estado, cargar, useAlmacen, importar, suscribir, guardarSeleccion, guardarAjustes } from './datos/almacen.js';
import { ENTORNO, conOneDrive, esDev } from './config.js';
import { entrar, terminarEntrada, sesionGuardada } from './datos/sesion.js';
import { iniciarSincronizacion, sincronizar, sincronizarLuego } from './datos/onedrive.js';
import { Btn, BtnZip, ir, navegacion } from './ui.js';
import { readZip, dataFolderFiles } from '../../src/zip-read.js';
import { seguirLecturas } from './lectura.js';
import * as Imp from './pantallas/imprimir.js';
import * as Prod from './pantallas/productos.js';
import * as Aj from './pantallas/ajustes.js';
import * as Nuevo from './pantallas/nuevo.js';
import * as Datos from './pantallas/datos.js';
import * as Impr from './pantallas/impresora.js';
import * as Int from './pantallas/internet.js';
import * as Rec from './pantallas/receta.js';
import { Logo } from './pantallas/logo.js';
import { Cargar } from './pantallas/cargar.js';
import { Enviar } from './pantallas/enviar.js';
import { anotarRuta, desplazamientoDe } from './vuelta.js';
import { iniciarRecogida } from './envios.js';
import { vistaPrevia } from './etiquetas.js';

const ruta = () => (location.hash.replace(/^#/, '') || '/imprimir').split('?')[0];

function pantalla(r) {
  const s = r.split('/').filter(Boolean).map(decodeURIComponent);
  const [a, b, c, d, e] = s;
  if (a === 'imprimir') {
    if (!b) return html`<${Imp.Elegir} />`;
    if (b === 'revisar') return html`<${Imp.Revisar} />`;
    if (b === 'receta') return html`<${Rec.UnaVez} key=${c} id=${c} desde=${d} />`;
    if (b === 'peso') return html`<${Imp.Peso} key=${c} id=${c} desde=${d} />`;
    // La primera vez en este teléfono (o con otra marca de impresora), antes de imprimir: preparar el teléfono
    if (b === 'telefono') return Impr.telefonoListo() ? html`<${Imp.Telefono} />` : html`<${Impr.Preparar} desde="imprimir" />`;
    if (b === 'preparar') return html`<${Impr.Preparar} key=${c} desde=${c} />`;
    if (b === 'pc') return html`<${Imp.Pc} />`;
    if (b === 'listo') return html`<${Imp.Listo} />`;
    if (b === 'ayuda') return html`<${Imp.Ayuda} />`;
  }
  if (a === 'productos') {
    if (!b) return html`<${Prod.Lista} />`;
    if (!c) return html`<${Prod.Ficha} id=${b} />`;
    const pant = { etiqueta: Prod.Etiqueta, grande: Prod.Grande, lleva: Prod.Lleva, eliminar: Prod.Eliminar, nombre: Prod.Nombre,
      datos: Datos.Datos, fotos: Datos.Fotos, internet: Int.Internet, receta: Rec.Guardada }[c];
    if (c === 'sello') return html`<${Prod.Sello} id=${b} sello=${d} />`;
    if (c === 'color') return html`<${Aj.Color} key=${b} id=${b} desde="ficha" />`;
    if (c === 'codigo') return html`<${Aj.CodigoProducto} key=${b} id=${b} />`;
    if (c === 'fotos' && d === 'nuevas') return html`<${Nuevo.Fotos} key=${b} productoId=${b} />`;
    if (c === 'editar') return html`<${Datos.Editar} key=${d} id=${b} campo=${d} />`;
    if (pant) return html`<${pant} key=${b} id=${b} />`;
  }
  if (a === 'nuevo') {
    if (!b) return html`<${Nuevo.Fotos} />`;
    if (b === 'nombre') return html`<${Nuevo.SoloNombre} key=${d} desde=${c} inicial=${d} />`;   // /<sección>/<nombre>: desde el buscador
    if (b === 'lectura') return html`<${Nuevo.Lectura} key=${c} id=${c} />`;
  }
  // Códigos de barras y Colores del aro: en Productos desde el 14-12-2026 (antes en Ajustes; esas direcciones siguen)
  const [x, y, z, w] = a === 'ajustes' && (b === 'codigos' || b === 'colores') ? [b, c, d, e] : [a, b, c, d];
  if (x === 'colores') return y ? html`<${Aj.Color} key=${y} id=${y} />` : html`<${Aj.Colores} />`;
  if (x === 'codigos') {
    if (!y) return html`<${Aj.Codigos} />`;
    if (z === 'pasar' && w) return html`<${Aj.Pasar2} num=${y} id=${w} />`;
    if (z === 'pasar') return html`<${Aj.Pasar} num=${y} />`;
    if (z === 'quitar') return html`<${Aj.Quitar} num=${y} />`;
    return html`<${Aj.Codigo} num=${y} />`;
  }
  if (a === 'logo') return html`<${Logo} desde=${b} />`;
  if (a === 'cargar' && esDev()) return html`<${Cargar} />`;
  if (a === 'enviar' && esDev()) return html`<${Enviar} />`;
  if (a === 'ajustes') {
    if (!b) return html`<${Aj.Ajustes} />`;
    if (b === 'impresora') return c ? html`<${Impr.EditarImpresora} key=${c} campo=${c} />` : html`<${Impr.Impresora} />`;
    if (b === 'prueba') return html`<${Impr.Prueba} />`;
  }
  return html`<${Imp.Elegir} />`;
}

/**
 * Desplaza a y cuando la pantalla nueva ya está dibujada. Algunas (Revisar) terminan de dibujarse después: se insiste
 * hasta 2 s, hasta que la posición quede quieta unos cuadros, salvo que la persona toque la pantalla. (Antes se miraba
 * si la posición había cambiado: también cambia sola cuando la pantalla nueva se dibuja un instante después, y entonces
 * la lista quedaba en otro lugar; 23-12-2026.)
 */
const GESTOS = ['pointerdown', 'touchstart', 'wheel', 'keydown'];
let dejarDeVolver = null;
function volverA(y) {
  dejarDeVolver?.();
  window.scrollTo(0, 0);
  if (!y) return;
  const hasta = Date.now() + 2000;
  let quieta = 0, sigue = true;
  const fin = () => { sigue = false; GESTOS.forEach((g) => window.removeEventListener(g, fin)); };
  dejarDeVolver = fin;
  GESTOS.forEach((g) => window.addEventListener(g, fin, { passive: true }));
  const paso = () => {
    if (!sigue) return;
    if (Math.abs(window.scrollY - y) > 2) { window.scrollTo(0, y); quieta = 0; } else quieta++;
    if (quieta < 12 && Date.now() < hasta) requestAnimationFrame(paso); else fin();
  };
  requestAnimationFrame(paso);
}

/** Primera vez: entrar con Microsoft (o, en la versión de prueba, cargar la marca inventada). */
function Bienvenida({ error, trayendo }) {
  const [ocupado, setOcupado] = useState(false);
  const demo = async () => {
    setOcupado(true);
    const base = new URL('../../demo/', import.meta.url);
    const archivos = [{ ruta: 'company.json', contenido: await (await fetch(new URL('company.json', base))).text() }];
    for (const n of ['almendras-chocolate', 'mani-tostado', 'mezcla-demo', 'pasas-con-aceite', 'pistachos-salados', 'salsa-demo']) {
      archivos.push({ ruta: `products/${n}.json`, contenido: await (await fetch(new URL(`products/${n}.json`, base))).text() });
    }
    await importar(archivos);
  };
  // Carpeta de OneDrive vacía: cargar la copia de los datos (.zip). Se guarda aquí y se sube sola a OneDrive (que crea
  // la carpeta). Solo aparece con la carpeta vacía, así que no puede pisar datos.
  const [errZip, setErrZip] = useState(null);
  const cargarZip = async (f) => {
    setOcupado(true); setErrZip(null);
    try {
      const archivos = dataFolderFiles(await readZip(await f.arrayBuffer()));
      await importar(archivos, { pendiente: true });
    } catch (e) {
      setErrZip(e.message === 'sin_company' ? T.inicio.zipSinDatos : T.inicio.zipMalo);
      setOcupado(false);
    }
  };
  return html`<div class="app" style=${`--ts:${estado.ajustes.ts ?? 1}`}><div class="zona"><main class="cuerpo centro">
    <h1 style="margin-top:32px">${T.inicio.titulo}</h1>
    ${trayendo ? html`<span class="girando" aria-hidden="true"></span><p class="espera-tx">${T.nuevo.todavia}</p><p role="status">${T.inicio.trayendo}</p>`
    : conOneDrive() ? html`<p>${T.inicio.entrarD}</p>
      ${error && html`<div class="nota" role="alert"><span class="tx">${error}</span></div>`}
      ${trayendo === false ? html`<p>${T.inicio.vacia} ${T.inicio.cargarZipD}</p>
        ${errZip && html`<div class="nota" role="alert"><span class="tx">${errZip}</span></div>`}
        ${ocupado && html`<p role="status">${T.inicio.cargandoZip}</p>`}
        <${BtnZip} deshabilitado=${ocupado} onArchivo=${cargarZip}>${T.inicio.cargarZip}<//>`
      : html`<${Btn} onClick=${() => entrar()}>${T.inicio.entrar}<//>`}`
    : html`<p>${T.inicio.demo}</p><${Btn} deshabilitado=${ocupado} onClick=${demo}>${T.inicio.cargarDemo}<//>`}
  </main></div></div>`;
}

function App() {
  useAlmacen();
  const [r, setR] = useState(ruta());
  const [inicio, setInicio] = useState({ error: null, trayendo: null });
  const actual = useRef(ruta());
  // Estos dos corren antes de que la pantalla se vea (useLayoutEffect). Después de dibujar llegaban tarde: se perdía un
  // toque apenas aparecía la app, o el foco pasaba al título cuando la persona ya estaba en un campo (25-12-2026).
  useLayoutEffect(() => {
    const f = () => {
      const nueva = ruta();
      anotarRuta(nueva, actual.current, window.scrollY);
      actual.current = nueva;
      const y = navegacion.comoEstaba === nueva ? desplazamientoDe(nueva) : 0;
      navegacion.comoEstaba = null;
      setR(nueva);
      volverA(y);
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  useLayoutEffect(() => {
    // Al cambiar de pantalla, el foco va al título (lectores de pantalla y teclado)
    const h = document.querySelector('#contenido h1');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }, [r]);
  useEffect(() => {
    (async () => {
      if (!conOneDrive()) { iniciarRecogida(); return; }   // en las pruebas
      try {
        const nueva = await terminarEntrada();
        if (nueva || (await sesionGuardada())) {
          if (!estado.company) setInicio({ error: null, trayendo: true });
          await sincronizar();
          setInicio({ error: null, trayendo: estado.company ? null : false });
          iniciarSincronizacion();
          iniciarRecogida();
        }
      } catch (e) {
        const msg = e.code === 'cuenta_no_permitida' ? T.inicio.cuentaNoPermitida : e.code === 'cancelado' ? T.inicio.cancelado : T.inicio.errorEntrar;
        setInicio({ error: msg, trayendo: null });
      }
    })();
  }, []);
  if (!estado.listo) return html`<p class="solo-lector" role="status">${T.comun.cargando}</p>`;
  if (!estado.company) return html`<${Bienvenida} ...${inicio} />`;
  return pantalla(r);
}

async function arrancar() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  anotarRuta(ruta());
  await cargar();
  // Sincronizar tras un cambio de datos o un archivo nuevo; no tras un cambio de la vista (el estado de la propia
  // sincronización), que la volvía a lanzar cada 2 s sin fin (18-11-2026).
  suscribir((tipo) => { if (tipo !== 'vista' && conOneDrive()) sincronizarLuego(); });
  render(html`<${App} />`, document.getElementById('app'));
  seguirLecturas();   // lecturas en espera (cuota, servicio ocupado): siguen solas
  document.title = ENTORNO.nombre;
}
arrancar();

// Para las pruebas automáticas (Playwright): cargar datos sin pasar por OneDrive
window.__etiquetas = { importar, estado, ir, guardarSeleccion, guardarAjustes, vistaPrevia };   // para las pruebas (test/app-flujos.test.js)
