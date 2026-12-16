// La app de punta a punta en un teléfono emulado, con los datos de ejemplo y el servidor local (se salta sin Chromium):
// filtros, peso en la fila, etiqueta de respaldo (servidor caído, límite, sin internet) igual a la del servidor,
// completar un dato en Revisar, «El proveedor no lo dice», datos de internet y recetas (16-12-2026).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const PORT = 8911;
const URL_APP = `http://localhost:${PORT}/app/`;
let chromium, nav, servidor, skip = false;
try { ({ chromium } = await import('playwright')); nav = await chromium.launch(); } catch { skip = 'sin Chromium'; }

const demo = () => {
  const products = readdirSync(`${raiz}demo/products`).map((f) => JSON.parse(readFileSync(`${raiz}demo/products/${f}`, 'utf8')));
  const simple = (id, product_name, x = {}) => ({ format_version: 1, id, type: 'simple', status: 'pending', product_name, description: [product_name.toUpperCase()],
    presentations: [{ net_weight_g: 100, container: 'small_pouch', barcode: null, barcode_source: null }], ...x });
  const sinOrigen = structuredClone(products.find((p) => p.id === 'mani-tostado'));
  Object.assign(sinOrigen, { id: 'mani-sin-origen', product_name: 'Maní sin origen' });
  sinOrigen.composition.country_of_origin = null;
  sinOrigen.presentations = [{ net_weight_g: 100, container: 'small_pouch', barcode: null, barcode_source: null }];
  return { company: JSON.parse(readFileSync(`${raiz}demo/company.json`, 'utf8')),
    products: [...products, sinOrigen, simple('chia', 'Chía'), simple('fantasia', 'Té de fantasía'), simple('mix-cliente', 'Mix del cliente', { type: 'mix' })] };
};

before(async () => {
  if (skip) return;
  servidor = spawn(process.execPath, ['scripts/app-server.mjs'], { cwd: raiz, env: { ...process.env, PORT: String(PORT), USDA_API_KEY: '' } });
  await new Promise((ok, mal) => { servidor.stdout.on('data', ok); servidor.on('exit', () => mal(new Error('el servidor no partió'))); });
});
after(async () => { await nav?.close(); servidor?.kill(); });

async function abrir({ dpr = 2.625 } = {}) {
  const ctx = await nav.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  const pg = await ctx.newPage();
  const errores = [];
  pg.on('pageerror', (e) => errores.push(String(e)));
  await pg.goto(URL_APP);
  await pg.waitForFunction(() => window.__etiquetas);
  const { company, products } = demo();
  await pg.evaluate(async ({ company, products }) => {
    await window.__etiquetas.importar([{ ruta: 'company.json', contenido: company }, ...products.map((p) => ({ ruta: `products/${p.id}.json`, contenido: p }))]);
  }, { company, products });
  await pg.goto(`${URL_APP}#/imprimir`);
  await pg.reload();
  await pg.getByRole('heading', { name: 'Imprimir etiquetas' }).waitFor();
  const ir = async (r) => { await pg.evaluate((x) => { location.hash = x; }, r); };
  const mas = (p) => pg.getByRole('button', { name: new RegExp(`^(Agregar|Sumar|Una más|Más).*${p}`, 'i') }).first().click();
  return { ctx, pg, ir, mas, errores };
}
const PESO = { 'mani-tostado': 100, 'mezcla-demo': 150, 'almendras-chocolate': 50 };
/** Espera a que la etiqueta quede guardada (la del servidor). */
async function guardada(pg, id, pedido, ms = 60_000) {
  for (const fin = Date.now() + ms; Date.now() < fin;) {
    if ((await pg.evaluate(([i, p]) => window.__etiquetas.vistaPrevia(i, p), [id, pedido])).guardada) return;
    await pg.waitForTimeout(250);
  }
  throw new Error(`${id}: no se guardó`);
}
const ficha = (pg, id) => pg.evaluate((x) => window.__etiquetas.estado.products.get(x), id);

test('Productos: el cuadro no se toca y «Filtros ✕» filtra, cambia y se quita', { skip }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/productos');
  await pg.getByRole('button', { name: 'Filtros', exact: true }).click();
  await pg.getByRole('button', { name: /^Sin datos/ }).click();
  assert.equal(await pg.locator('.prod').count(), 3);
  await pg.getByText('Sin datos: 3 productos').waitFor();
  const equis = pg.locator('.filtros .equis');
  const caja = await equis.boundingBox();
  assert.ok(caja.width >= 48 && caja.height >= 48);
  await pg.getByLabel('Buscar producto').fill('zzz');
  await pg.getByText('No hay productos con «zzz» en «Sin datos».').waitFor();
  await equis.click();
  await pg.getByLabel('Buscar producto').fill('');
  assert.ok(await pg.locator('.prod').count() > 3);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('etiqueta de respaldo: avisa corto, deja imprimir, no se guarda y mide igual que la del servidor', { skip, timeout: 120_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  let falla = { status: 500, body: JSON.stringify({ error: 'Error del servidor', detalle: 'prueba' }) };
  let pedidos = 0;
  await pg.route('**/api/etiqueta', (r) => { pedidos++; return falla ? r.fulfill({ contentType: 'application/json', ...falla }) : r.continue(); });
  const elegir = (sel) => pg.evaluate((s) => window.__etiquetas.guardarSeleccion(s), sel);
  await elegir({ 'mani-tostado': { n: 2, peso: PESO['mani-tostado'], variante: {} } });
  await ir('/imprimir/revisar');
  await pg.getByText('La etiqueta de Maní tostado puede verse un poco distinta.').waitFor();
  await pg.getByText('Ver el detalle').click();
  await pg.getByText('El servidor respondió 500: prueba').waitFor();
  assert.equal(await pg.locator('.hueco').count(), 0);
  await pg.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await pg.getByText('Todavía no se puede. Imprime esta o inténtalo más tarde.').waitFor();
  assert.equal(pedidos, 2);
  assert.equal(await pg.getByRole('button', { name: /Imprimir desde el teléfono/ }).getAttribute('aria-disabled'), null);
  const local = await pg.evaluate(() => window.__etiquetas.vistaPrevia('mani-tostado', { peso: 100, variante: {} }));
  assert.equal(local.guardada, false);

  await elegir({ 'mani-tostado': { n: 1, peso: 100, variante: {} }, 'mezcla-demo': { n: 1, peso: 150, variante: {} }, 'almendras-chocolate': { n: 1, peso: 50, variante: {} } });
  await pg.getByText('3 etiquetas pueden verse un poco distintas.').waitFor();
  const locales = await pg.evaluate(async (peso) => { const r = {}; for (const id of Object.keys(peso)) r[id] = (await window.__etiquetas.vistaPrevia(id, { peso: peso[id], variante: {} })).result; return r; }, PESO);

  // El servidor vuelve: se piden de nuevo y miden lo mismo (misma variante y largo del reverso)
  falla = null;
  await pg.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await pg.getByText(/pueden? verse un poco distint/).waitFor({ state: 'detached' });
  await guardada(pg, 'almendras-chocolate', { peso: 50, variante: {} });
  for (const id of Object.keys(locales)) {
    await guardada(pg, id, { peso: PESO[id], variante: {} });
    const s = await pg.evaluate((x) => window.__etiquetas.vistaPrevia(x.id, { peso: x.peso, variante: {} }), { id, peso: PESO[id] });
    assert.ok(s.guardada, id);
    for (const k of ['backLengthMm', 'variant']) assert.deepEqual(locales[id][k], s.result[k], `${id}: ${k}`);
  }
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('sin internet y límite de navegador: el texto corto y el reintento solo', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir } = await abrir();
  let n = 0;
  await pg.route('**/api/etiqueta', (r) => (++n === 1 ? r.fulfill({ status: 429, contentType: 'application/json', body: '{"code":"espera","segundos":1}' }) : r.continue()));
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'mani-tostado': { n: 1, peso: 100, variante: {} } }));
  await ir('/imprimir/revisar');
  await guardada(pg, 'mani-tostado', { peso: 100, variante: {} });
  assert.equal(n, 2);
  await ctx.setOffline(true);
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'pasas-con-aceite': { n: 1, peso: 100, variante: {} } }));
  await pg.getByText(/^Sin internet, la etiqueta de .* puede verse un poco distinta\.$/).waitFor();
  await ctx.close();
});

test('Revisar: completar el origen ahí mismo, y «El proveedor no lo dice» se puede cambiar', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'mani-sin-origen': { n: 1, peso: 100, variante: {} } }));
  await ir('/imprimir/revisar');
  await pg.getByText('Maní sin origen sale sin la línea «Origen».').waitFor();
  await pg.getByRole('button', { name: 'Completar' }).click();
  await pg.getByRole('button', { name: 'El proveedor no lo dice' }).click();
  await pg.getByText('Maní sin origen sale sin la línea «Origen».').waitFor({ state: 'detached' });
  await ir('/productos/mani-sin-origen');
  await pg.getByText('El proveedor no dice «Origen»').waitFor();
  await pg.getByRole('button', { name: 'Ir a imprimir' }).waitFor();
  await pg.getByRole('button', { name: 'Cambiar', exact: true }).click();
  await pg.locator('textarea#t').fill('Chile');
  await pg.getByRole('button', { name: 'Guardar' }).click();
  await pg.getByRole('button', { name: 'Ir a imprimir' }).click();
  await pg.getByRole('heading', { name: /Revisa/ }).waitFor();
  const p = await ficha(pg, 'mani-sin-origen');
  assert.equal(p.composition.country_of_origin, 'Chile');
  assert.ok(!(p.confirmed_alerts ?? []).some((a) => a.alert === 'missing_origin'));
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('datos de internet: la biblioteca llena la ficha; lo que no está se puede pedir', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/productos/chia/internet');
  await pg.getByText('Hay datos de «chía».').waitFor();
  await pg.getByRole('button', { name: 'Usar estos datos' }).click();
  await pg.getByText('Chía ya tiene sus datos.').waitFor();
  assert.equal((await ficha(pg, 'chia')).nutrition.per_100g.energy_kcal.value, 374);
  await ir('/productos/fantasia/internet');
  await pg.getByText('No encontramos datos confiables de Té de fantasía.').waitFor();
  await pg.getByRole('button', { name: 'Pedir que lo completen' }).click();
  await pg.getByText('Pedido enviado. Si tienes la bolsa, también puedes sacarle fotos.').waitFor();
  await pg.reload();
  await pg.getByText('Pedido enviado.').waitFor();
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('receta solo esta vez y guardada en el producto', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/imprimir/receta/mix-cliente');
  for (const [p, g] of [['Maní tostado', '200'], ['Pistachos salados', '100']]) {
    const op = await pg.locator('#rec-agregar option', { hasText: p }).first().getAttribute('value');
    await pg.locator('#rec-agregar').selectOption(op);
    await pg.locator('.rec-fila input').last().fill(g);
  }
  assert.deepEqual(await pg.locator('.rec-pct').allTextContents(), ['66,7 %', '33,3 %']);
  await pg.getByRole('button', { name: 'Usar solo esta vez' }).click();
  await pg.getByText('100 g · receta de esta vez').waitFor();
  assert.equal((await ficha(pg, 'mix-cliente')).status, 'pending');
  await ir('/imprimir/revisar');
  await guardada(pg, 'mix-cliente', await pg.evaluate(() => window.__etiquetas.estado.seleccion['mix-cliente']));
  await ir('/imprimir/receta/mix-cliente');
  await pg.getByRole('button', { name: 'Guardarla en el producto' }).click();
  await pg.getByText('Se guardó la receta de Mix del cliente.').waitFor();
  const p = await ficha(pg, 'mix-cliente');
  assert.equal(p.status, 'active');
  assert.equal(Math.round(p.recipe.components.reduce((s, c) => s + c.g_per_100g, 0) * 100), 10000);
  assert.deepEqual(errores, []);
  await ctx.close();
});
