// Listas de Imprimir y Productos (14-12-2026): buscar por nombre, reconocer los datos de internet y las intensidades
// de la hoja de prueba de color.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sinTildes, filtrarPorNombre, esDeInternet } from '../app/js/buscar.js';
import { masIntenso } from '../app/js/prueba-color.js';

const prods = ['Chía', 'Nuez de Brasil', 'Nueces', 'Maní con sal', 'Té verde del cerro'].map((n) => ({ product_name: n }));

test('buscar: sin tildes ni mayúsculas y en cualquier parte del nombre', () => {
  assert.equal(sinTildes('  Té  VERDE '), 'te verde');
  assert.deepEqual(filtrarPorNombre(prods, 'nuez').map((p) => p.product_name), ['Nuez de Brasil']);
  assert.deepEqual(filtrarPorNombre(prods, 'NUE').map((p) => p.product_name), ['Nuez de Brasil', 'Nueces']);
  assert.deepEqual(filtrarPorNombre(prods, 'chia').map((p) => p.product_name), ['Chía']);
  assert.deepEqual(filtrarPorNombre(prods, 'con sal').map((p) => p.product_name), ['Maní con sal']);
  assert.equal(filtrarPorNombre(prods, '').length, prods.length);
  assert.equal(filtrarPorNombre(prods, 'xyz').length, 0);
});

test('datos de internet: la energía viene de una fuente de nivel 3 o 4', () => {
  const p = (nivel, extra = {}) => ({ type: 'simple', status: 'active', nutrition: { per_100g: { energy_kcal: { value: 1, source: 'f1' } } },
    sources: [{ id: 'f1', level: nivel }], ...extra });
  assert.equal(esDeInternet(p(3)), true);
  assert.equal(esDeInternet(p(4)), true);
  assert.equal(esDeInternet(p(1)), false);
  assert.equal(esDeInternet(p(3, { status: 'pending' })), false);
  assert.equal(esDeInternet(p(3, { type: 'mix' })), false);
  assert.equal(esDeInternet({ type: 'simple', status: 'pending' }), false);
});

test('hoja de prueba: más croma sin cambiar el color de base', () => {
  assert.equal(masIntenso('#5E6670', 1), '#5E6670');
  const c = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r0, g0, b0] = c('#E96589');
  const [r1, g1, b1] = c(masIntenso('#E96589', 1.3));
  assert.ok(r1 - b1 > r0 - b0, 'el rosado queda más saturado');
  assert.ok(Math.abs(g1 - g0) < 40);
});
