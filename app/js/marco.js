// Estructura de cada pantalla: menú al costado (PC, desde 760 px) o pestañas abajo (teléfono), con las tres secciones
// «Imprimir etiquetas · Productos · Ajustes»; acción principal fija abajo; barra «Deshacer» (ronda 4b).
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

/**
 * Una pantalla. sec: sección marcada en la navegación; raiz: pantalla principal de la sección (logo y título);
 * cab: cabecera («Volver»); fijo: acción principal fija abajo.
 */
export function Pantalla({ sec, raiz, titulo, cab, fijo, centro, children }) {
  const logo = logoUrl();
  const ts = estado.ajustes.ts ?? 1;
  return html`<div class=${`app${raiz ? ' raiz' : ''}`} style=${`--ts:${ts}`} data-letra=${ts > 1 ? 'grande' : 'normal'}>
    <nav class="lado" aria-label=${T.secciones.nombreNav}><div class="lado-in">
      ${logo && html`<img class="logo-lado" alt=${T.app.logo} src=${logo} />`}<${Nav} sec=${sec} lado=${true} /></div></nav>
    <div class="zona">
      ${cab}
      <main class=${`cuerpo${centro ? ' centro' : ''}`} id="contenido">
        ${raiz && html`<div class="titulo">${logo && html`<img class="logo-chico" alt=${T.app.logo} src=${logo} />`}<h1>${titulo}</h1></div>`}
        ${!raiz && titulo && html`<h1>${titulo}</h1>`}
        ${children}
      </main>
      <div class="pie"><${Barra} />${fijo && html`<div class="fijo">${fijo}</div>`}
        <nav class="pestanas" aria-label=${T.secciones.nombreNav}><${Nav} sec=${sec} lado=${false} /></nav></div>
    </div>
  </div>`;
}
