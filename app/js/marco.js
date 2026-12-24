// Estructura de cada pantalla: menú al costado (PC, desde 760 px) o pestañas abajo (teléfono), con las tres secciones
// «Imprimir etiquetas · Productos · Ajustes»; acción principal fija abajo (en las listas, flotando a la derecha); barra
// «Deshacer» (ronda 4b).
import { useEffect, useState } from '../vendor/preact-htm.js';
import { html, Ico, ir, Barra } from './ui.js';
import { T } from '../textos.js';
import { estado } from './datos/almacen.js';

const SECCIONES = [['imprimir', T.secciones.imprimir, 'imp', '/imprimir'], ['productos', T.secciones.productos, 'bolsa', '/productos'],
  ['ajustes', T.secciones.ajustes, 'ajustes', '/ajustes']];

// Sin número en Productos (14-12-2026, decisiones-3 (64) punto 7): lo que hay por revisar se ve en la línea de
// resumen de Productos.
function Nav({ sec }) {
  return SECCIONES.map(([id, nombre, ico, ruta]) => html`<button class="nav" type="button" aria-current=${id === sec ? 'page' : undefined}
    onClick=${() => ir(ruta)}><span class="ico"><${Ico} n=${ico} /></span><span class="t">${nombre}</span></button>`);
}

export function logoUrl() {
  const m = estado.marca;
  return m?.urls?.[m.assets?.logo] ?? null;
}

/** El logo de la marca. Si hay archivos para bajar, se toca para compartirlos o guardarlos (24-12-2026). */
function LogoMarca({ clase, sec }) {
  const url = logoUrl();
  if (!url) return null;
  if (!estado.marca.descargas.length) return html`<img class=${clase} alt=${T.logo.titulo} src=${url} />`;
  return html`<button type="button" class="logo-btn" aria-label=${T.logo.abrir} onClick=${() => ir(`/logo/${sec}`)}><img class=${clase} alt="" src=${url} /></button>`;
}

/** ¿La página está en el medio? (ni arriba de todo ni al final) */
const enElMedio = () => window.scrollY > 8 && window.scrollY < document.documentElement.scrollHeight - window.innerHeight - 8;

/**
 * Acción principal de una lista larga (24-12-2026): flota abajo a la derecha, al alcance del pulgar. Arriba de todo y al
 * final de la lista se ve con su texto; al bajar se contrae, para tapar menos. Contraída muestra `corta` y el número n
 * o, sin ellos, solo el ícono. Apagada (nada elegido: «Imprimir 0») queda en el mismo lugar y del mismo tamaño, y al
 * tocarla avisa qué falta (`alApagado`). Para el lector de pantalla se llama siempre igual: el texto completo.
 */
function BotonFlotante({ ico, texto, detalle, corta, n, onClick, apagado, alApagado }) {
  const [corto, setCorto] = useState(enElMedio());
  useEffect(() => {
    const ver = () => setCorto(enElMedio());
    ver();
    window.addEventListener('scroll', ver, { passive: true });
    window.addEventListener('resize', ver);
    const alto = new ResizeObserver(ver);   // la lista también cambia de largo sin moverse (buscar, abrir «Revisar»)
    alto.observe(document.getElementById('contenido'));
    return () => { window.removeEventListener('scroll', ver); window.removeEventListener('resize', ver); alto.disconnect(); };
  }, []);
  return html`<div class=${`flota${corto ? ' corto' : ''}`}><button type="button" class=${`btn primario fab${corta ? ' palabra' : ''}`}
    style=${corta ? `--cifras:${String(n).length}` : ''} aria-label=${[texto, detalle].filter(Boolean).join(': ')} aria-disabled=${apagado ? 'true' : undefined} onClick=${apagado ? alApagado : onClick}>
    <span class="fab-largo" aria-hidden="true"><${Ico} n=${ico} /><span>${texto}${detalle && html`<small>${detalle}</small>`}</span></span>
    <span class="fab-corto" aria-hidden="true">${corta ? html`${corta}<b>${n}</b>` : html`<${Ico} n=${ico} />`}</span></button></div>`;
}

/**
 * Una pantalla. sec: sección marcada en la navegación; raiz: pantalla principal de la sección (logo y título);
 * cab: cabecera («Volver»); fijo: acción principal fija abajo; flota: la de una lista larga (BotonFlotante).
 */
export function Pantalla({ sec, raiz, titulo, cab, fijo, flota, centro, children }) {
  const ts = estado.ajustes.ts ?? 1;
  return html`<div class=${`app${raiz ? ' raiz' : ''}`} style=${`--ts:${ts}`} data-letra=${ts > 1 ? 'grande' : 'normal'}>
    <nav class="lado" aria-label=${T.secciones.nombreNav}><div class="lado-in">
      <${LogoMarca} clase="logo-lado" sec=${sec} /><${Nav} sec=${sec} lado=${true} /></div></nav>
    <div class=${`zona${flota ? ' con-flota' : ''}`}>
      ${cab}
      <main class=${`cuerpo${centro ? ' centro' : ''}`} id="contenido">
        ${raiz && html`<div class="titulo"><${LogoMarca} clase="logo-chico" sec=${sec} /><h1>${titulo}</h1></div>`}
        ${!raiz && titulo && html`<h1>${titulo}</h1>`}
        ${children}
      </main>
      <div class="pie">${flota && html`<${BotonFlotante} ...${flota} />`}<${Barra} />${fijo && html`<div class="fijo">${fijo}</div>`}
        <nav class="pestanas" aria-label=${T.secciones.nombreNav}><${Nav} sec=${sec} lado=${false} /></nav></div>
    </div>
  </div>`;
}
