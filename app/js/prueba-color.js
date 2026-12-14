// Hoja de prueba de color (14-12-2026, decisiones-3 (64) punto 4, opción A): los colores del aro en tres
// intensidades (A actual, B +15 % y C +30 % de croma, en OKLab, como la opción «fotográfico») y una etiqueta completa
// (logo, sellos, íconos). Se imprime igual desde el computador y desde el teléfono, en el mismo papel: si la etiqueta
// completa sale pálida solo desde el teléfono, la causa es el camino de impresión, no los colores.
import { colorCorrector } from '../../src/sheet/page.js';
import { labelBox } from '../../src/sheet/plan.js';
import { MM } from '../../src/template/geometry.js';
import { ringLetterColor } from '../../src/ring-colors.js';

export const INTENSIDADES = [['A', 1], ['B', 1.15], ['C', 1.3]];
const PAPEL = { width: 215.9, height: 279.4 };   // carta, mm
const CSS_PX_PER_MM = 96 / 25.4;
const SCALE = CSS_PX_PER_MM / MM;

const h2 = (v) => v.toString(16).padStart(2, '0').toUpperCase();
/** El color con el croma multiplicado por k (k = 1: el mismo). */
export function masIntenso(hex, k) {
  const f = colorCorrector(`L1S${k}`);
  if (!f) return hex.toUpperCase();
  const [r, g, b] = f(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return `#${h2(r)}${h2(g)}${h2(b)}`;
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * La hoja: { css, html, paper }. productos: [{ nombre, color }] (los que tienen color del aro); etiqueta: { html,
 * result } de una etiqueta hecha (la vista previa) o null; textos: { titulo, fecha, leyenda, impresaDesde, etiqueta }.
 */
export function hojaPrueba({ productos, etiqueta, textos }) {
  const M = 8;                        // margen, mm
  const cols = 4;
  const anchoCol = (PAPEL.width - 2 * M) / cols;
  const disco = 8.5, sep = 2, alto = 13.2;
  const celdas = productos.map((p, i) => {
    const x = M + (i % cols) * anchoCol, y = 30 + Math.floor(i / cols) * alto;
    const discos = INTENSIDADES.map(([letra, k], j) => {
      const c = masIntenso(p.color, k);
      return `<div style="position:absolute;left:${(j * (disco + sep)).toFixed(2)}mm;top:3.4mm;width:${disco}mm;height:${disco}mm;border-radius:50%;background:${c};color:${ringLetterColor(c)};display:flex;align-items:center;justify-content:center;font:800 9pt Montserrat,Arial,sans-serif">${letra}</div>`;
    }).join('');
    return `<div style="position:absolute;left:${x.toFixed(2)}mm;top:${y.toFixed(2)}mm;width:${(anchoCol - 2).toFixed(2)}mm;height:${alto}mm">`
      + `<div style="font:600 6.5pt Arial,sans-serif;color:#000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.nombre)}</div>${discos}</div>`;
  }).join('');
  let etq = '';
  if (etiqueta?.html && etiqueta.result) {
    const b = labelBox(etiqueta.result.cut, etiqueta.result.freeEnd);
    const X = (PAPEL.width - b.widthMm) / 2;
    const Y = PAPEL.height - M - b.heightMm;
    etq = `<div style="position:absolute;left:${M}mm;top:${(Y - 5).toFixed(2)}mm;font:700 8pt Arial,sans-serif;color:#000">${esc(textos.etiqueta)}</div>`
      + `<div style="position:absolute;left:${(X - b.leftPx / MM).toFixed(3)}mm;top:${Y.toFixed(3)}mm;transform:scale(${SCALE.toFixed(6)});transform-origin:0 0">${etiqueta.html}</div>`;
  }
  const cab = `<div style="position:absolute;left:${M}mm;top:${M}mm;right:${M}mm;font:400 8pt Arial,sans-serif;color:#000;line-height:1.35">`
    + `<div style="font:700 12pt Arial,sans-serif">${esc(textos.titulo)}</div><div>${esc(textos.fecha)} · ${esc(textos.leyenda)}</div>`
    + `<div style="margin-top:1.5mm;font-weight:700">${esc(textos.impresaDesde)}</div></div>`;
  const css = `@page { size: ${PAPEL.width}mm ${PAPEL.height}mm; margin: 0 }`
    + `.sheet { position: relative; width: ${PAPEL.width}mm; height: ${PAPEL.height}mm; overflow: hidden; background: #FFFFFF; -webkit-print-color-adjust: exact; print-color-adjust: exact }`;
  return { css, html: `<section class="sheet">${cab}${celdas}${etq}</section>`, paper: PAPEL };
}
