// De un nombre a una ficha (23-12-2026): el identificador, la descripción del frente, si el nombre ya está usado, la
// ficha de un producto agregado solo con su nombre (sin fotos) y el cambio de nombre. Sin dependencias del navegador,
// para probarlo con node --test.

import { sinTildes } from './buscar.js';
import { withoutPlantGuess } from '../../src/working-record.js';
import { SHORT_WORDS } from '../../src/template/html.js';

/** El nombre sin espacios de más (un salto de línea cuenta como espacio). */
export const limpio = (x) => String(x ?? '').replace(/\s+/g, ' ').trim();
/** Lo que se escribió en el buscador como nombre de producto: con mayúscula al principio. */
export const comoNombre = (x) => { const n = limpio(x); return n.charAt(0).toUpperCase() + n.slice(1); };

const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48).replace(/-$/, '') || 'producto';
/** Identificador (nombre del archivo) que ningún producto usa. productos: Map por id. */
export function idLibre(nombre, productos) {
  const base = slug(nombre);
  let id = base;
  for (let i = 2; productos.has(id); i++) id = `${base}-${i}`;
  return id;
}

// Palabras cortas que no quedan solas al final de una línea: van con la que sigue
const UNIDAS = new Set(SHORT_WORDS.map((w) => w.toUpperCase()));
/** Descripción del frente: el nombre en mayúsculas, en hasta 3 líneas de unas 18 letras. */
export function descripcionDe(nombre) {
  const grupos = [];
  let corta = '';
  for (const w of limpio(nombre).toUpperCase().split(' ')) {
    if (UNIDAS.has(w)) corta += `${w} `; else { grupos.push(corta + w); corta = ''; }
  }
  if (corta) grupos.push(`${grupos.pop() ?? ''} ${corta}`.trim());
  const lineas = [];
  for (const g of grupos) {
    const u = lineas[lineas.length - 1];
    if (u && `${u} ${g}`.length <= 18) lineas[lineas.length - 1] = `${u} ${g}`; else lineas.push(g);
  }
  if (lineas.length <= 3) return lineas;
  return [lineas.slice(0, -2).join(' '), ...lineas.slice(-2)];
}

/** El producto que ya se llama así (sin contar tildes, mayúsculas ni espacios), o null. sinId: el que cambia de nombre. */
export const conEseNombre = (nombre, productos, sinId = null) =>
  [...productos.values()].find((p) => p.id !== sinId && sinTildes(p.product_name) === sinTildes(nombre)) ?? null;

/** ¿El nombre dice que es una mezcla? («Mix tropical», «Mezcla de semillas») */
export const pareceMezcla = (nombre) => /(^|[^a-z])(mix|mezclas?|surtidos?)($|[^a-z])/.test(sinTildes(nombre));

/** Presentación de un producto nuevo: sobre chico de 50 g, sin código de barras. */
export const PRESENTACION = { net_weight_g: 50, container: 'small_pouch', barcode: null, barcode_source: null };

/**
 * Ficha de un producto del que solo se sabe el nombre: «Sin datos», con su color del aro y la presentación de siempre.
 * mezcla: la arma la empresa (sus datos salen de la receta). Una hierba o especia conocida la completa workingRecord.
 */
export function fichaSoloNombre(nombre, { productos, color = null, mezcla = false }) {
  const n = limpio(nombre);
  return { format_version: 1, id: idLibre(n, productos), type: mezcla ? 'mix' : 'simple', status: 'pending', product_name: n,
    description: descripcionDe(n), ring_color: color, presentations: [{ ...PRESENTACION }] };
}

/**
 * La ficha con otro nombre. La descripción del frente cambia con él si decía lo mismo que el nombre (la que se escribió
 * aparte no se toca), y los ingredientes que la app puso por el nombre de una planta se vuelven a mirar con el nuevo.
 */
export function conOtroNombre(p, nombre) {
  const n = limpio(nombre);
  const igual = sinTildes((p.description ?? []).join(' ')) === sinTildes(p.product_name);
  return { ...withoutPlantGuess(p), product_name: n, ...(igual ? { description: descripcionDe(n) } : {}) };
}
