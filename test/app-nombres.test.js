// Agregar un producto solo con su nombre y cambiar un nombre (23-12-2026, decisiones-3 (71) A): la ficha que se guarda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { limpio, comoNombre, idLibre, descripcionDe, conEseNombre, pareceMezcla, fichaSoloNombre, conOtroNombre } from '../app/js/nombres.js';
import { workingRecord } from '../src/working-record.js';

const ajv = addFormats(new Ajv2020({ allErrors: true, strict: false }));
const valida = ajv.compile(JSON.parse(readFileSync(new URL('../schema/product.schema.json', import.meta.url), 'utf8')));
const bien = (p) => assert.ok(valida(p), JSON.stringify(valida.errors));
const mapa = (...ps) => new Map(ps.map((p) => [p.id, p]));

test('identificador: sin tildes ni símbolos, y otro si ya está usado', () => {
  assert.equal(idLibre('Té Ñandú (500 g)', new Map()), 'te-nandu-500-g');
  assert.equal(idLibre('Chía', mapa({ id: 'chia' }, { id: 'chia-2' })), 'chia-3');
  assert.equal(idLibre('🌿', new Map()), 'producto');
  const largo = idLibre(`${'a'.repeat(47)} bc`, new Map());
  assert.match(largo, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test('descripción del frente: en mayúsculas, hasta 3 líneas y sin dejar «con» o «de» al final de una línea', () => {
  assert.deepEqual(descripcionDe('Chía'), ['CHÍA']);
  assert.deepEqual(descripcionDe('Té  tardes con canela'), ['TÉ TARDES', 'CON CANELA']);
  assert.deepEqual(descripcionDe('Maní con chocolate de leche'), ['MANÍ CON CHOCOLATE', 'DE LECHE']);
  assert.deepEqual(descripcionDe('Semillas de la huerta de la abuela'), ['SEMILLAS', 'DE LA HUERTA', 'DE LA ABUELA']);
  assert.equal(descripcionDe('Mezcla de frutas deshidratadas y semillas tostadas sin sal agregada').length, 3);
  assert.deepEqual(descripcionDe('Tipo A'), ['TIPO A']);
});

test('nombre usado: sin contar tildes, mayúsculas ni espacios; el que se está cambiando no cuenta', () => {
  const ps = mapa({ id: 'chia', product_name: 'Chía' }, { id: 'mani', product_name: 'Maní tostado' });
  assert.equal(conEseNombre(' MANI  tostado', ps).id, 'mani');
  assert.equal(conEseNombre('Maní', ps), null);
  assert.equal(conEseNombre('chía', ps, 'chia'), null);
});

test('mezcla: solo si el nombre lo dice', () => {
  for (const n of ['Mix tropical', 'mezcla de semillas', 'Frutos secos (mix)', 'Surtido dulce']) assert.ok(pareceMezcla(n), n);
  for (const n of ['Mixto', 'Remezclado', 'Almendras', 'Té del bosque', '']) assert.ok(!pareceMezcla(n), n);
});

test('ficha solo con el nombre: cumple el formato, queda sin datos y una hierba conocida se completa sola', () => {
  const p = fichaSoloNombre('  Nueces  pecanas ', { productos: mapa({ id: 'nueces-pecanas' }), color: '#3C9A4A' });
  bien(p);
  assert.deepEqual([p.id, p.type, p.status, p.product_name, p.description, p.ring_color], ['nueces-pecanas-2', 'simple', 'pending', 'Nueces pecanas', ['NUECES PECANAS'], '#3C9A4A']);
  assert.deepEqual(p.presentations, [{ net_weight_g: 50, container: 'small_pouch', barcode: null, barcode_source: null }]);
  assert.equal(workingRecord(p).status, 'pending');
  bien(fichaSoloNombre('Mix tropical', { productos: new Map(), mezcla: true }));   // sin colores libres: null
  assert.equal(fichaSoloNombre('Mix tropical', { productos: new Map(), mezcla: true }).type, 'mix');
  const h = workingRecord(fichaSoloNombre('Té de manzanilla', { productos: new Map() }));
  assert.deepEqual([h.status, h.composition.ingredients, h.nutrition_exempt], ['active', 'manzanilla (Matricaria recutita)', 'stimulant']);
});

test('cambiar nombre: la descripción lo sigue si decía lo mismo; la escrita aparte no se toca', () => {
  const p = { id: 'x', type: 'simple', status: 'pending', product_name: 'Nuezes', description: ['NUEZES'], presentations: [] };
  assert.deepEqual(conOtroNombre(p, 'Nueces  mariposa').description, ['NUECES MARIPOSA']);
  assert.deepEqual(conOtroNombre({ ...p, description: ['NUECES', 'DE LA ZONA'] }, 'Nueces').description, ['NUECES', 'DE LA ZONA']);
});

test('cambiar nombre: los ingredientes que puso la app por el nombre de una planta no quedan con el nombre nuevo', () => {
  const sinDatos = fichaSoloNombre('Menta', { productos: new Map() });
  // Todavía sin guardar nada más: se vuelve a reconocer
  assert.equal(workingRecord(conOtroNombre(sinDatos, 'Boldo')).composition.ingredients, 'boldo (Peumus boldus)');
  // Guardada con lo que puso la app (por ejemplo, al cambiarle el color) y un dato escrito a mano
  const guardada = structuredClone(workingRecord(sinDatos));
  guardada.ring_color = '#3C9A4A';
  guardada.composition.country_of_origin = 'Chile';
  guardada.composition.field_sources = { country_of_origin: 'app' };
  guardada.sources.push({ id: 'app', level: 1, kind: 'manual', from: 'Escrito en la app', date: '2026-12-23', files: [] });
  bien(guardada);
  const otra = workingRecord(conOtroNombre(guardada, 'Boldo'));
  bien(otra);
  assert.deepEqual([otra.composition.ingredients, otra.composition.name_as_ingredient, otra.composition.country_of_origin, otra.ring_color], ['boldo (Peumus boldus)', 'boldo', 'Chile', '#3C9A4A']);
  assert.deepEqual(otra.sources.map((s) => s.id), ['app', 'planta']);
  // Con un nombre que no es de una planta: sin ingredientes, alérgenos sin saber y vuelve a pedir su tabla
  const nuez = conOtroNombre(guardada, 'Nueces');
  bien(nuez);
  assert.deepEqual([nuez.status, nuez.composition.ingredients, nuez.composition.contains, nuez.nutrition_exempt, nuez.composition.country_of_origin], ['pending', null, null, undefined, 'Chile']);
  assert.equal(workingRecord(nuez).status, 'pending');
  // Lo que la persona confirmó no se toca
  const confirmada = { ...guardada, field_states: { ingredients: 'confirmed' } };
  assert.equal(conOtroNombre(confirmada, 'Mentita').composition.ingredients, 'menta (Mentha sp.)');
});

test('limpio: espacios y saltos de línea', () => { assert.equal(limpio(' Mix\n tropical  '), 'Mix tropical'); });
test('lo buscado como nombre: sin espacios de más y con mayúscula al principio', () => {
  assert.deepEqual([' nueces  pecanas', 'ñoquis', 'Té VERDE', ''].map(comoNombre), ['Nueces pecanas', 'Ñoquis', 'Té VERDE', '']);
});
