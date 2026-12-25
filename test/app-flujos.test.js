// La app de punta a punta en un teléfono emulado, con los datos de ejemplo y el servidor local (se salta sin Chromium):
// filtros, peso en la fila, etiqueta de respaldo (servidor caído, límite, sin internet) igual a la del servidor,
// completar un dato en Revisar, «El proveedor no lo dice», datos de internet y recetas (16-12-2026).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeZip } from '../lectura/zip.js';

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
  // Una mezcla con pasas que se pueden cambiar al imprimir (rubias o morenas; 18-12-2026)
  const mix = structuredClone(products.find((p) => p.id === 'mezcla-demo'));
  Object.assign(mix, { id: 'mix-pasas', product_name: 'Mix con pasas' });
  mix.presentations = [{ net_weight_g: 50, container: 'small_pouch', barcode: null, barcode_source: null }];
  const pasas = (id, product_name) => {
    const x = structuredClone(products.find((p) => p.id === 'pasas-con-aceite'));
    Object.assign(x, { id, product_name, status: 'inactive' });
    x.presentations[0].barcode = null;
    return x;
  };
  const [rubias, morenas] = [pasas('pasas-rubias-demo', 'Pasas rubias'), pasas('pasas-morenas-demo', 'Pasas morenas')];
  mix.recipe.components[1] = { ...mix.recipe.components[1], product: 'pasas-rubias-demo', alternatives: ['pasas-morenas-demo'] };
  // Una infusión sin tabla (RSA art. 115 b ii) a partir del maní (datos ficticios)
  const hierba = structuredClone(products.find((p) => p.id === 'mani-tostado'));
  Object.assign(hierba, { id: 'hierba-demo', product_name: 'Hierba demo', description: ['HIERBA DEMO'], highlight: [], nutrition_exempt: 'stimulant',
    nutrition: { serving: null, per_100g: {} } });
  hierba.presentations = [{ net_weight_g: 50, container: 'small_pouch', barcode: null, barcode_source: null }];
  Object.assign(hierba.composition, { ingredients: 'hojas de hierba demo (Planta ficticia)', contains: [], usage_instructions: null });
  return { company: JSON.parse(readFileSync(`${raiz}demo/company.json`, 'utf8')),
    products: [...products, sinOrigen, mix, rubias, morenas, hierba, simple('chia', 'Chía'), simple('fantasia', 'Té de fantasía'), simple('mix-cliente', 'Mix del cliente', { type: 'mix' })] };
};

before(async () => {
  if (skip) return;
  servidor = spawn(process.execPath, ['scripts/app-server.mjs'], { cwd: raiz, env: { ...process.env, PORT: String(PORT), USDA_API_KEY: '' } });
  await new Promise((ok, mal) => { servidor.stdout.on('data', ok); servidor.on('exit', () => mal(new Error('el servidor no partió'))); });
});
after(async () => { await nav?.close(); servidor?.kill(); });

/** entorno: 'produccion' o 'dev' (si no, la app local); cambiar(productos): ajusta los datos de ejemplo de esa copia. */
async function abrir({ dpr = 2.625, entorno = null, cambiar = (x) => x } = {}) {
  const ctx = await nav.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  if (entorno) {
    await ctx.route('**/app/entorno.js', (r) => r.fulfill({ contentType: 'text/javascript',
      body: `export default ${JSON.stringify({ id: entorno, nombre: 'Etiquetas', version: '0.12.0', api: '', microsoft: null })};` }));
  }
  const pg = await ctx.newPage();
  const errores = [];
  pg.on('pageerror', (e) => errores.push(String(e)));
  await pg.goto(URL_APP);
  await pg.waitForFunction(() => window.__etiquetas);
  const { company, products: deEjemplo } = demo();
  const products = cambiar(deEjemplo);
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
    for (const k of ['lengthMm', 'variant']) assert.deepEqual(locales[id][k], s.result[k], `${id}: ${k}`);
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
  assert.deepEqual(await pg.locator('.rec-pct output').allTextContents(), ['66,7 %', '33,3 %']);
  // «Maní tostado · 66,7 %» junto al nombre y la «g» dentro del cuadro de los gramos (18-12-2026)
  assert.equal((await pg.locator('.rec-fila .n').first().textContent()).trim(), 'Maní tostado · 66,7 %');
  const [cuadro, g] = [await pg.locator('.rec-g').first().boundingBox(), await pg.locator('.rec-g span').first().boundingBox()];
  assert.ok(g.x + g.width <= cuadro.x + cuadro.width && g.x > cuadro.x + cuadro.width / 2);
  await pg.getByRole('button', { name: 'Usar solo esta vez' }).click();
  await pg.locator('li.prod', { hasText: 'Mix del cliente' }).locator('.chip.mix', { hasText: 'Receta' }).waitFor();
  assert.deepEqual(await pg.locator('li.prod', { hasText: 'Mix del cliente' }).locator('.chip.mix .var > span').allTextContents(), ['Receta', 'de esta vez']);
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

// ---- 18-12-2026 (decisiones-3 (68) y (67)) ----
const caja = (l) => l.boundingBox();

test('Imprimir: «Filtros ✕» como en Productos; «Ir a imprimir» vuelve a la misma posición, con la búsqueda y el filtro', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, errores } = await abrir();
  await pg.getByRole('button', { name: 'Filtros', exact: true }).click();
  await pg.getByRole('button', { name: /^Con datos de internet|^Sin datos/ }).first().click();
  const equis = pg.locator('.filtros .equis');
  assert.ok((await caja(equis)).width >= 48);
  await equis.click();
  await pg.getByLabel('Buscar producto').fill('a');
  // Bajar hasta un producto y entrar a él por su tarjeta «Revisar»
  const fila = pg.locator('li.prod', { hasText: 'Maní sin origen' });
  await fila.getByRole('button', { name: /Revisar/ }).click();
  // El desplazamiento en el momento de tocar (Playwright desplaza para que el botón quede libre del pie fijo)
  await pg.evaluate(() => document.addEventListener('click', () => { window.__y = window.scrollY; }, { capture: true, once: true }));
  await fila.locator('.rev-tarjeta button').first().click();
  const y = await pg.evaluate(() => window.__y);
  assert.ok(y > 100, `desplazamiento ${y}`);
  await pg.getByRole('button', { name: 'Ir a imprimir' }).click();
  await pg.getByRole('heading', { name: 'Imprimir etiquetas' }).waitFor();
  await pg.waitForFunction((y0) => Math.abs(window.scrollY - y0) < 3, y);
  assert.equal(await pg.getByLabel('Buscar producto').inputValue(), 'a');
  assert.ok(await fila.locator('.rev-tarjeta').isVisible(), 'la tarjeta «Revisar» sigue abierta');
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('fila del Mix: «50 g | Pasas / rubias ▾» junto a − y + con letra Normal; sola con Muy grande', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, errores } = await abrir();
  await pg.getByLabel('Buscar producto').fill('mix con pasas');
  const chip = pg.locator('.chip.mix');
  await chip.waitFor();
  assert.deepEqual(await chip.locator('.var > span').allTextContents(), ['Pasas', 'rubias']);
  const [l1, l2] = await chip.locator('.var > span').evaluateAll((e) => e.map((x) => x.getBoundingClientRect().top));
  assert.ok(l2 > l1 + 10, 'en dos líneas');
  const [c, m] = [await caja(chip), await caja(pg.locator('.cont').first())];
  assert.ok(Math.abs((c.y + c.height / 2) - (m.y + m.height / 2)) < 2, 'en la misma fila');
  assert.ok(c.height >= 48 && c.height <= 50, `alto ${c.height}`);
  await pg.evaluate(() => window.__etiquetas.guardarAjustes({ ts: 1.3 }));
  await pg.waitForFunction(() => document.querySelector('.app').dataset.letra === 'grande');
  const [c2, m2] = [await caja(chip), await caja(pg.locator('.cont').first())];
  assert.ok(m2.y >= c2.y + c2.height - 1, '− y + bajan');
  const lineas = await chip.locator('.var > span').evaluateAll((e) => e.map((x) => Math.round(x.getBoundingClientRect().top)));
  assert.equal(lineas[0], lineas[1], 'en una línea');
  assert.ok(m2.x + m2.width > 300, '− y + a la derecha');
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('Revisar: aviso de datos de internet con «Sacar fotos de la bolsa»; botón secundario único; Origen con ejemplo', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/productos/chia/internet');
  await pg.getByRole('button', { name: 'Usar estos datos' }).click();
  await pg.getByText('Chía ya tiene sus datos.').waitFor();
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ chia: { n: 1, peso: 100, variante: {} }, 'mani-sin-origen': { n: 1, peso: 100, variante: {} } }));
  await ir('/imprimir/revisar');
  await pg.getByText('Chía usa datos de internet, que pueden no ser los de tu proveedor.').waitFor();
  const fotos = pg.getByRole('button', { name: 'Sacar fotos de la bolsa' });
  const estilo = await fotos.evaluate((b) => { const s = getComputedStyle(b); return [s.borderTopWidth, s.borderTopColor, s.color, s.fontWeight, s.borderTopLeftRadius, s.backgroundColor]; });
  // 2,5 px se dibujan con los píxeles del teléfono (en este, 2,3 px: Chrome informa 2px)
  assert.ok(parseFloat(estilo[0]) >= 2, estilo[0]);
  assert.deepEqual(estilo.slice(1), ['rgb(72, 90, 23)', 'rgb(72, 90, 23)', '700', '10px', 'rgb(255, 255, 255)']);
  assert.ok((await caja(fotos)).height >= 48);
  await pg.getByRole('button', { name: 'Completar' }).first().click();
  assert.equal(await pg.locator('textarea#t').getAttribute('placeholder'), 'Ej.: Argentina');
  const nodice = pg.getByRole('button', { name: 'El proveedor no lo dice' });
  assert.equal(await nodice.locator('svg use').getAttribute('href'), '#i-nodice');
  assert.ok(parseFloat(await nodice.evaluate((b) => getComputedStyle(b).borderTopWidth)) >= 2);
  await fotos.click();
  await pg.getByRole('heading', { name: /fotos/i }).first().waitFor();
  assert.match(await pg.evaluate(() => location.hash), /#\/productos\/chia\/fotos\/nuevas/);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('pedidos: «Pedir que lo completen» queda en el servidor y la app dev (o local) los muestra en Imprimir', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/productos/fantasia/internet');
  await pg.getByRole('button', { name: 'Pedir que lo completen' }).click();
  await pg.getByText('Pedido enviado. Si tienes la bolsa, también puedes sacarle fotos.').waitFor();
  await pg.waitForTimeout(300);
  await pg.reload();   // «al abrir la app» se consulta
  await ir('/imprimir');
  await pg.getByText('Pedidos de Frutos Demo (1)').click();
  await pg.locator('.pedido', { hasText: 'Té de fantasía' }).waitFor();
  await pg.getByRole('button', { name: 'Marcar resuelto el pedido de Té de fantasía' }).click();
  await pg.getByText('Pedido de Té de fantasía marcado como resuelto.').waitFor();
  await pg.getByText(/^Pedidos de Frutos Demo/).waitFor({ state: 'detached' });
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('infusión sin tabla: la vista previa sin tabla, «Tabla nutricional» en Qué lleva la etiqueta y la preparación se pide', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const v = await pg.evaluate(() => window.__etiquetas.vistaPrevia('hierba-demo', { peso: 50, variante: {} }));
  assert.ok(v.html && !v.html.includes('INFORMACIÓN NUTRICIONAL'));
  // El reverso va en dos columnas y «Ver el reverso en grande» muestra una en cada mitad (24-12-2026)
  assert.match(v.result.variant, /^no-table@/);
  await ir('/productos/hierba-demo/grande');
  await pg.getByRole('heading', { name: 'Datos y fechas' }).waitFor();
  await pg.getByRole('heading', { name: 'Marca y redes' }).waitFor();
  await ir('/productos/hierba-demo/lleva');
  await pg.getByText(/Este producto no lleva tabla: es una infusión sin otros ingredientes/).waitFor();
  await ir('/productos/hierba-demo/datos');
  await pg.getByText('Falta cómo prepararla. Mientras tanto, la etiqueta sale sin esa línea.').waitFor();
  await pg.getByRole('button', { name: 'Escribir el dato' }).first().click();
  await pg.locator('textarea#t').fill('Beber 3 tazas al día');
  await pg.getByRole('button', { name: 'Guardar' }).click();
  // Desde la v0.12, el aviso dice qué texto es y se cambia ahí mismo (24-12-2026)
  const dosis = pg.locator('.nota', { hasText: 'La etiqueta dice «tazas al día». Habla de salud o de dosis' });
  await dosis.getByRole('button', { name: 'Cambiar' }).click();
  await pg.getByRole('heading', { name: 'Preparación' }).waitFor();
  await ir('/productos/hierba-demo/editar/nutrition_exempt');
  await pg.getByRole('radio', { name: /Lleva tabla/ }).check();
  await pg.getByRole('button', { name: 'Guardar' }).click();
  await pg.getByText('La etiqueta lleva la tabla nutricional.').waitFor();
  assert.equal((await ficha(pg, 'hierba-demo')).nutrition_exempt, undefined);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('letras de la etiqueta: las del servidor (Arimo), nunca las del dispositivo', { skip }, async () => {
  const css = readFileSync(`${raiz}app/estilos.css`, 'utf8');
  for (const f of ['Arial', 'Helvetica']) assert.match(css, new RegExp(`@font-face\\{font-family:${f};src:url\\(fonts/arimo\\.woff2\\)`));
  assert.doesNotMatch(css, /local\(/);
  assert.match(readFileSync(`${raiz}app/sw.js`, 'utf8'), /fonts\/arimo\.woff2/);
});

// ---- 23-12-2026 (decisiones-3 (70)) ----
test('sin datos: se elige, se revisa con un solo aviso y se imprime igual; el servidor hace la etiqueta sin tabla', { skip, timeout: 90_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await pg.getByLabel('Buscar producto').fill('fantas');
  await pg.getByRole('button', { name: 'Una etiqueta más de Té de fantasía' }).click();
  await ir('/imprimir/revisar');
  await pg.getByText('La etiqueta de Té de fantasía no cumple la norma: faltan los ingredientes, la tabla nutricional, los alérgenos y el origen. Tampoco se sabe si lleva sellos «ALTO EN».').waitFor();
  assert.equal(await pg.locator('.nota').count(), 1);
  await guardada(pg, 'fantasia', { peso: 100, variante: {} });
  const boton = pg.getByRole('button', { name: /^Imprimir igual/ });
  await pg.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Imprimir igual') && !b.getAttribute('aria-disabled')));
  assert.equal(await pg.getByText(/puede verse un poco distinta/).count(), 0);
  await boton.click();
  await pg.getByRole('heading', { name: /teléfono/ }).waitFor();
  // Con todos sus datos, el botón es el de siempre
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'mani-tostado': { n: 1, peso: 100, variante: {} } }));
  await ir('/imprimir/revisar');
  await pg.getByRole('button', { name: /^Imprimir desde el teléfono/ }).waitFor();
  // Una mezcla sin receta ofrece armarla
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'mix-cliente': { n: 1, peso: 100, variante: {} } }));
  await pg.getByRole('button', { name: 'Armar la receta' }).click();
  await pg.getByRole('heading', { name: 'Receta de Mix del cliente' }).waitFor();
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('la ficha sin datos es la de siempre; los datos se escriben a mano y dejan de faltar', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/productos/fantasia');
  await pg.getByText('La etiqueta se puede imprimir, pero sale sin ingredientes').waitFor();
  await pg.locator('.previa .etq-escala').waitFor();
  await pg.getByRole('button', { name: /Qué lleva la etiqueta/ }).click();
  await pg.getByText('Todavía no se sabe si lleva sellos').waitFor();
  await ir('/productos/fantasia/datos');
  await pg.getByText('Faltan 11 datos. Mientras tanto, la etiqueta sale sin ellos.').waitFor();
  await pg.getByRole('button', { name: 'Ingredientes', exact: true }).click();
  await pg.locator('textarea#t').fill('Papaya, azúcar, maní, sorbato de potasio');
  await pg.getByRole('button', { name: 'Guardar' }).click();
  // Lo agregado decide los sellos y los alérgenos que nombran los ingredientes quedan por confirmar
  await pg.getByText('Por confirmar', { exact: true }).waitFor();
  let p = await ficha(pg, 'fantasia');
  assert.equal(p.status, 'active');
  assert.deepEqual(p.composition.added, [{ nutrient: 'sugar', ingredient: 'azúcar' }]);
  assert.deepEqual([p.composition.contains, p.field_states.contains], [['peanut'], 'unconfirmed']);
  assert.equal(p.composition.ingredients, 'Papaya, azúcar, {maní}, sorbato de potasio');
  await pg.getByRole('button', { name: /^Confirmar «/ }).click();
  // El origen, desde su editor: «El proveedor no lo dice»
  await pg.getByRole('button', { name: 'Origen', exact: true }).click();
  await pg.getByRole('button', { name: 'El proveedor no lo dice' }).click();
  await pg.getByText('El proveedor no dice «Origen»').waitFor();
  p = await ficha(pg, 'fantasia');
  assert.equal(p.field_states.contains, 'confirmed');
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('una infusión conocida sin datos: ingredientes por su nombre, por confirmar, y la etiqueta sin tabla', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await pg.evaluate(() => window.__etiquetas.importar([{ ruta: 'products/jamaica.json', contenido: { format_version: 1, id: 'jamaica', type: 'simple', status: 'pending',
    product_name: 'Flor de Jamaica', description: ['FLOR DE JAMAICA'], presentations: [{ net_weight_g: 50, container: 'small_pouch', barcode: null, barcode_source: null }] } }]));
  await ir('/productos/jamaica');
  await pg.getByText('Los ingredientes se pusieron por el nombre del producto: «flor de Jamaica (Hibiscus sabdariffa)».').waitFor();
  const v = await pg.evaluate(() => window.__etiquetas.vistaPrevia('jamaica', {}));
  assert.ok(v.html.includes('(<i>Hibiscus sabdariffa</i>)') && !v.html.includes('INFORMACIÓN NUTRICIONAL'));
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ jamaica: { n: 1, peso: 50, variante: {} } }));
  await ir('/imprimir/revisar');
  // Tiene lo principal: solo faltan líneas que se completan ahí mismo, también la preparación
  await pg.getByText('Flor de Jamaica sale sin las líneas «Puede contener», «Origen» y «Preparación».').waitFor();
  await pg.getByRole('button', { name: /^Imprimir desde el teléfono/ }).waitFor();
  await guardada(pg, 'jamaica', { peso: 50, variante: {} });
  await ir('/productos/jamaica/datos');
  await pg.getByRole('button', { name: /^Confirmar «flor de Jamaica/ }).click();
  await pg.getByText('quedó confirmado').waitFor();
  assert.equal((await ficha(pg, 'jamaica')).field_states.ingredients, 'confirmed');
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('ajustes de pantalla: botón del aviso centrado, «El proveedor no lo dice» en dos líneas, flecha hacia adentro y resumen por líneas', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/productos/chia/internet');
  await pg.getByRole('button', { name: 'Usar estos datos' }).click();
  await pg.getByText('Chía ya tiene sus datos.').waitFor();
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ chia: { n: 1, peso: 100, variante: {} } }));
  await ir('/imprimir/revisar');
  const foto = pg.locator('.nota .pastilla', { hasText: 'Sacar fotos de la bolsa' });
  await foto.waitFor();
  const [b, nota] = [await caja(foto), await caja(pg.locator('.nota', { hasText: 'Sacar fotos de la bolsa' }))];
  assert.ok(Math.abs((b.x + b.width / 2) - (nota.x + nota.width / 2)) < 2, 'centrado');
  await ir('/productos/mani-sin-origen/datos');
  const nodice = pg.getByRole('button', { name: 'El proveedor no lo dice' });
  await nodice.waitFor();
  const lineas = await nodice.evaluate((e) => { const r = document.createRange(); r.selectNodeContents([...e.childNodes].find((x) => x.nodeType === 3)); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
  assert.equal(lineas, 2);
  await ir('/productos');
  const filas = pg.locator('.resumen li');
  assert.ok(await filas.count() >= 2);
  assert.ok(!(await pg.locator('.resumen').textContent()).includes('·'));
  assert.equal(await filas.first().evaluate((e) => getComputedStyle(e, '::before').content), '"•"');
  // La receta sigue en una fila: los gramos y la tabla, con la flecha 14 px hacia adentro
  await pg.evaluate(async () => { const p = structuredClone(window.__etiquetas.estado.products.get('mani-tostado')); await window.__etiquetas.importar([{ ruta: 'products/mani-tostado.json', contenido: { ...p, nutrition_reference: { nutrition: p.nutrition, sources: [] } } }]); });
  await ir('/imprimir/receta/mezcla-demo');
  const tabla = pg.locator('.rec-fila', { hasText: 'Maní tostado' });
  const [g, s] = [await caja(tabla.locator('.rec-g')), await caja(tabla.locator('select'))];
  assert.ok(Math.abs((g.y + g.height / 2) - (s.y + s.height / 2)) < 2, 'en la misma fila');
  await ir('/imprimir/receta/mix-cliente');
  await pg.getByRole('heading', { name: 'Receta de Mix del cliente' }).waitFor();
  assert.match(await pg.locator('#rec-agregar').evaluate((e) => getComputedStyle(e).backgroundPosition), /right 14px|calc\(100% - 14px\)/);
  assert.deepEqual(errores, []);
  await ctx.close();
});

// ---- 23-12-2026 (decisiones-3 (71)) ----
test('producto nuevo sin fotos: basta con el nombre; no repite uno que ya existe y se puede deshacer', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/productos');
  await pg.getByRole('button', { name: 'Agregar producto' }).click();
  await pg.getByRole('heading', { name: 'Fotos de la bolsa del proveedor' }).waitFor();
  await pg.getByRole('button', { name: 'Agregar solo con el nombre' }).click();
  const campo = pg.getByLabel('Nombre del producto'), boton = pg.getByRole('button', { name: 'Agregar producto' });
  await boton.click();
  await pg.getByRole('alert').getByText('Escribe el nombre.').waitFor();
  await campo.fill('mani  tostado');
  assert.equal(await pg.getByRole('alert').count(), 0);
  await boton.click();
  await pg.getByRole('alert').getByText('Ya hay un producto con ese nombre.').waitFor();
  await pg.getByRole('button', { name: 'Abrir «Maní tostado»' }).waitFor();
  // Dos toques seguidos: un solo producto
  const antes = await pg.evaluate(() => window.__etiquetas.estado.products.size);
  await campo.fill('Nueces pecanas');
  await boton.dblclick();
  await pg.getByRole('heading', { name: 'Nueces pecanas' }).waitFor();
  await pg.getByText('Sin datos', { exact: true }).waitFor();
  await pg.locator('.previa .etq-escala').waitFor();
  assert.equal(await pg.evaluate(() => window.__etiquetas.estado.products.size), antes + 1);
  const p = await ficha(pg, 'nueces-pecanas');
  assert.deepEqual([p.status, p.type, p.description, p.presentations[0].net_weight_g], ['pending', 'simple', ['NUECES PECANAS'], 50]);
  await pg.getByText('Producto agregado.').waitFor();
  await pg.getByRole('button', { name: 'Deshacer' }).click();
  await pg.getByRole('heading', { name: 'Productos' }).waitFor();
  assert.equal(await pg.evaluate(() => window.__etiquetas.estado.products.size), antes);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('producto nuevo con nombre de mezcla: se pregunta quién la arma', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const agregar = async (nombre, opcion) => {
    await ir('/nuevo/nombre');
    await pg.getByLabel('Nombre del producto').fill(nombre);
    if (opcion) await pg.getByRole('radio', { name: opcion }).check();
    await pg.getByLabel('Nombre del producto').press('Enter');
    await pg.getByRole('heading', { name: nombre }).waitFor();
  };
  await ir('/nuevo/nombre');
  await pg.getByLabel('Nombre del producto').fill('Almendras peladas');
  assert.equal(await pg.getByRole('radio').count(), 0);
  await agregar('Mix tropical');   // lo común: la mezcla propia ya viene elegida
  assert.equal((await ficha(pg, 'mix-tropical')).type, 'mix');
  await pg.getByRole('button', { name: 'Armar la receta' }).click();
  await pg.getByRole('heading', { name: 'Receta de Mix tropical' }).waitFor();
  await agregar('Mezcla importada', /Viene lista del proveedor/);
  assert.equal((await ficha(pg, 'mezcla-importada')).type, 'simple');
  await pg.getByRole('button', { name: 'Sacar fotos de la bolsa' }).waitFor();
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('cambiar el nombre de una hierba: la especie y la descripción son las del nombre nuevo', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ir('/nuevo/nombre');
  await pg.getByLabel('Nombre del producto').fill('Menta');
  await pg.getByRole('button', { name: 'Agregar producto' }).click();
  await pg.getByText('«menta (Mentha sp.)»').waitFor();
  await pg.getByRole('button', { name: 'Cambiar nombre' }).click();
  await pg.getByLabel('Nombre del producto').fill('Chía');
  await pg.getByRole('button', { name: 'Guardar el nombre' }).click();
  await pg.getByRole('alert').getByText('Ya hay un producto con ese nombre.').waitFor();
  await pg.getByLabel('Nombre del producto').fill('Boldo');
  await pg.getByRole('button', { name: 'Guardar el nombre' }).click();
  await pg.getByText('«boldo (Peumus boldus)»').waitFor();
  assert.deepEqual((await ficha(pg, 'menta')).description, ['BOLDO']);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('nombre científico en cursiva: la etiqueta del dispositivo mide lo mismo que la del servidor', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const ingredientes = 'hojas de hibisco (hibiscus sabdariffa l.), menta piperita (Mentha x piperita), cola de caballo (Equisetum sp.), cáscara de naranja (Citrus sinensis), manzanilla (Matricaria recutita)';
  await pg.evaluate((t) => { const p = structuredClone(window.__etiquetas.estado.products.get('hierba-demo')); p.composition.ingredients = t;
    return window.__etiquetas.importar([{ ruta: 'products/hierba-demo.json', contenido: p }]); }, ingredientes);
  const vista = () => pg.evaluate(() => window.__etiquetas.vistaPrevia('hierba-demo', { peso: 50, variante: {} }));
  const local = await vista();
  assert.equal(local.guardada, false);
  assert.deepEqual([...local.html.matchAll(/<i>([^<]*)<\/i>/g)].map((m) => m[1]), ['Hibiscus sabdariffa', 'Mentha', 'piperita', 'Equisetum', 'Citrus sinensis', 'Matricaria recutita']);
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'hierba-demo': { n: 1, peso: 50, variante: {} } }));
  await ir('/imprimir/revisar');
  await guardada(pg, 'hierba-demo', { peso: 50, variante: {} });
  const servidorV = await vista();
  assert.equal([...servidorV.html.matchAll(/<i>/g)].length, 6);
  for (const k of ['lengthMm', 'variant', 'split']) assert.deepEqual(local.result[k], servidorV.result[k], k);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('eliminar y «Deshacer» enseguida: el archivo deja de estar por borrarse en OneDrive', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const bd = (f) => pg.evaluate(async (g) => { const { bd: b } = await import('/app/js/datos/bd.js'); return new Function('b', `return (${g})(b)`)(b); }, String(f));
  await bd((b) => b.guardar('sesion', { prueba: true }));   // con la cuenta puesta, lo eliminado se borra también en OneDrive
  await ir('/productos/chia/eliminar');
  await pg.getByRole('button', { name: 'Eliminar producto' }).click();
  await pg.getByText('Se eliminó «Chía».').waitFor();
  assert.equal(await bd(async (b) => (await b.todos('borrado:')).length), 1);
  await pg.getByRole('button', { name: 'Deshacer' }).click();
  await pg.waitForFunction(() => window.__etiquetas.estado.products.has('chia'));
  assert.equal(await bd(async (b) => (await b.todos('borrado:')).length), 0);
  assert.equal(await bd(async (b) => (await b.leer('f:products/chia.json')).pendiente), true);
  assert.deepEqual(errores, []);
  await ctx.close();
});

// ---- 24-12-2026 (decisiones-3 (73)) ----
test('buscador: la ✕ (48 px) se ve también sin escribir, borra sin abrir el teclado y no lo cierra si estaba abierto', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  for (const r of ['/imprimir', '/productos']) {
    await ir(r);
    const campo = pg.getByLabel('Buscar producto'), equis = pg.getByRole('button', { name: 'Borrar búsqueda' });
    const conFoco = () => campo.evaluate((c) => document.activeElement === c);
    await campo.waitFor();
    assert.equal(await equis.count(), 0);
    await campo.fill('pas');
    await campo.blur();
    const b = await caja(equis);
    assert.ok(b.width >= 48 && b.height >= 48, `${b.width} × ${b.height}`);
    await equis.tap();
    assert.deepEqual([await campo.inputValue(), await conFoco(), await equis.count()], ['', false, 0]);
    await campo.tap();
    await campo.fill('pas');
    await equis.tap();
    assert.deepEqual([await campo.inputValue(), await conFoco()], ['', true]);
  }
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('buscar un producto que no existe: se agrega con el nombre ya escrito y se vuelve a la búsqueda o a su ficha', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const campo = pg.getByLabel('Buscar producto'), nombre = pg.getByLabel('Nombre del producto');
  const agregar = pg.getByRole('button', { name: /^Agregar «/ });
  // Con 2 letras o con algo parecido fuera del filtro no se ofrece
  await campo.fill('zz');
  await pg.getByText('No hay productos con «zz». Revisa cómo lo escribiste.').waitFor();
  assert.equal(await agregar.count(), 0);
  await campo.fill('');
  await pg.getByRole('button', { name: 'Filtros', exact: true }).click();
  await pg.getByRole('button', { name: /^Sin datos/ }).click();
  await campo.fill('almendra');
  await pg.getByText('No hay productos con «almendra» en «Sin datos».').waitFor();
  assert.equal(await agregar.count(), 0);
  // Desde Imprimir, con el filtro puesto y el nombre corregido al confirmar: se vuelve a la lista y el producto se ve
  await campo.fill('  nueses pecanas ');
  await agregar.click();
  await pg.getByRole('heading', { name: 'Agregar producto' }).waitFor();
  assert.equal(await nombre.inputValue(), 'Nueses pecanas');
  await nombre.fill('Nueces pecanas');
  await pg.getByRole('button', { name: 'Agregar producto' }).click();
  await pg.getByText('Producto agregado.').waitFor();
  await pg.getByRole('button', { name: 'Una etiqueta más de Nueces pecanas' }).click();
  assert.deepEqual([await pg.evaluate(() => location.hash), await campo.inputValue()], ['#/imprimir', 'Nueces pecanas']);
  assert.equal((await ficha(pg, 'nueces-pecanas')).status, 'pending');
  // «Volver» deja la búsqueda como estaba; desde Productos se abre la ficha
  await ir('/productos');
  await campo.fill('té/hierba 50%');
  await agregar.click();
  assert.equal(await nombre.inputValue(), 'Té/hierba 50%');
  await pg.getByRole('button', { name: 'Volver a la búsqueda' }).click();
  await pg.getByText('No hay productos con «té/hierba 50%». Revisa cómo lo escribiste o agrégalo.').waitFor();
  await agregar.click();
  await pg.getByRole('button', { name: 'Agregar producto' }).click();
  await pg.getByRole('heading', { name: 'Té/hierba 50%' }).waitFor();
  assert.match(await pg.evaluate(() => location.hash), /^#\/productos\/te-hierba-50$/);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('botón flotante: a la derecha, con su texto arriba y al final; al bajar se contrae y sin nada elegido queda apagado', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const boton = pg.locator('.fab');
  const a = async (y) => { await pg.evaluate((v) => window.scrollTo(0, v), y); await pg.waitForTimeout(400); };
  const ver = async () => {
    const b = await caja(boton), ancho = await pg.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    assert.deepEqual(ancho, [360, 360], 'nada se sale de la pantalla');
    assert.ok(Math.abs(360 - 16 - (b.x + b.width)) < 1.5, `a la derecha: ${b.x + b.width}`);
    return b;
  };
  const texto = (l) => boton.locator(l).evaluate((e) => (getComputedStyle(e).opacity === '1' ? e.innerText.replace(/\s+/g, ' ').trim() : null));
  const FIN = 1e6;

  const elegir = (n) => pg.evaluate((v) => window.__etiquetas.guardarSeleccion(v ? { 'mani-tostado': { n: v, peso: 100, variante: {} } } : {}), n);
  const pinta = () => boton.evaluate((e) => [e.getAttribute('aria-disabled'), getComputedStyle(e).borderStyle, getComputedStyle(e).backgroundColor]);
  const APAGADO = ['true', 'solid', 'rgb(255, 255, 255)'];

  // Sin nada elegido: arriba dice qué hacer, apagado y con el borde continuo; al bajar, «Imprimir 0»
  assert.equal(await texto('.fab-largo'), 'Revisar e imprimir Toca + en un producto');
  assert.deepEqual(await pinta(), APAGADO);
  await a(300);
  const cero = await ver();
  assert.deepEqual([await texto('.fab-largo'), await texto('.fab-corto'), await pinta()], [null, 'Imprimir 0', APAGADO]);
  // Al elegir la primera, el mismo botón en el mismo lugar: solo cambian el color y el número
  await elegir(1);
  await pg.locator('.fab:not([aria-disabled])').waitFor();
  assert.deepEqual([await ver(), await texto('.fab-corto'), await pinta()], [cero, 'Imprimir 1', [null, 'solid', 'rgb(72, 90, 23)']]);
  // Apagado se puede tocar: avisa qué falta y no sale de la lista
  await elegir(0);
  await pg.locator('.fab[aria-disabled="true"]').waitFor();
  await boton.tap({ force: true });   // Playwright no toca un botón apagado por su cuenta
  await pg.getByText('Elige al menos una etiqueta: toca + en un producto.').waitFor();
  assert.equal(await pg.evaluate(() => location.hash), '#/imprimir');
  // Con varias
  await elegir(12);
  await pg.locator('.fab:not([aria-disabled])').waitFor();
  const corto = await ver();
  assert.deepEqual([await texto('.fab-largo'), await texto('.fab-corto')], [null, 'Imprimir 12']);
  assert.ok(corto.width < 160 && corto.height >= 56, `${corto.width} × ${corto.height}`);
  assert.match(await boton.getAttribute('aria-label'), /^Revisar e imprimir: 12 etiquetas · \d hojas carta$/);   // el nombre completo también contraído
  await a(FIN);
  const largo = await ver();
  assert.ok(largo.width > corto.width + 80);
  assert.match(await texto('.fab-largo'), /^Revisar e imprimir 12 etiquetas · \d hojas carta$/);
  const ultima = await caja(pg.locator('.item').last());
  assert.ok(ultima.y + ultima.height <= largo.y, 'al final no tapa la última fila');
  // Al achicarse la lista (sin bajar ni subir) vuelve a verse con su texto
  await a(300);
  await pg.getByLabel('Buscar producto').evaluate((c) => { c.value = 'tostado'; c.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.waitForFunction(() => !document.querySelector('.flota').classList.contains('corto'));
  await boton.tap();
  await pg.getByRole('heading', { name: /Revisa/ }).waitFor();

  await ir('/productos');
  await pg.getByRole('heading', { name: 'Productos' }).waitFor();
  assert.equal(await texto('.fab-largo'), 'Agregar producto');
  await a(300);
  const mas = await ver();
  assert.ok(Math.abs(mas.width - 58) < 1.5 && Math.abs(mas.height - 58) < 1.5, `${mas.width} × ${mas.height}`);
  await pg.getByRole('button', { name: 'Agregar producto' }).tap();
  await pg.getByRole('heading', { name: 'Fotos de la bolsa del proveedor' }).waitFor();
  assert.deepEqual(errores, []);
  await ctx.close();
});

/** Pone en la app archivos de marca: [ruta, ancho, alto] (una imagen vacía de ese tamaño; sin medidas, el assets.json). */
const ponerMarca = (pg, archivos) => pg.evaluate(async (l) => {
  const png = (w, h) => new Promise((ok) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.toBlob(ok); });
  await window.__etiquetas.importar(await Promise.all(l.map(async ([ruta, w, h = w]) => ({ ruta, contenido: w ? await png(w, h) : { logo: 'logo.png', seals: {}, icons: {} } }))));
}, archivos);

test('logo: se baja desde el logo de arriba y desde Ajustes; cada archivo va a su uso por su tamaño', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const poner = (archivos) => ponerMarca(pg, archivos);
  const arriba = pg.getByRole('button', { name: 'Logo de Frutos Demo: compartir o guardar' });
  // Sin archivos para bajar: el logo es solo una imagen y Ajustes no lleva la fila
  await poner([['marca/assets.json'], ['marca/logo.png', 100]]);
  await pg.getByRole('img', { name: 'Logo de Frutos Demo' }).waitFor();
  await ir('/ajustes');
  await pg.getByRole('heading', { name: 'Ajustes' }).waitFor();
  assert.deepEqual([await arriba.count(), await pg.getByRole('button', { name: /^Logo/ }).count()], [0, 0]);

  await poner([['marca/descargas/a_grande.png', 2400], ['marca/descargas/b_chico.png', 1080], ['marca/descargas/c_mas_chico.png', 300]]);
  for (const s of ['imprimir', 'productos', 'ajustes']) {
    await ir(`/${s}`);
    await arriba.click();
    await pg.getByRole('heading', { name: 'Logo de Frutos Demo' }).waitFor();
    await pg.getByRole('button', { name: 'Volver' }).click();
    assert.equal(await pg.evaluate(() => location.hash), `#/${s}`);
  }
  await pg.getByRole('button', { name: /^Logo Para redes sociales/ }).click();
  await pg.evaluate(() => { window.__c = []; navigator.canShare = () => true; navigator.share = async (d) => { window.__c.push([d.files[0].name, d.files[0].type]); }; });
  await pg.getByRole('button', { name: 'Compartir: Para redes sociales' }).click();
  await pg.getByRole('button', { name: 'Compartir: Para la imprenta' }).click();
  await pg.waitForFunction(() => window.__c.length === 2);
  assert.deepEqual(await pg.evaluate(() => window.__c), [['b_chico.png', 'image/png'], ['a_grande.png', 'image/png']]);
  const bajados = [];
  pg.on('download', (d) => bajados.push(d.suggestedFilename()));
  await pg.getByRole('button', { name: 'Guardar: Para la imprenta' }).dblclick();   // dos toques: un solo archivo
  await pg.getByText('El logo quedó en Descargas.').waitFor();
  await pg.waitForTimeout(400);
  assert.deepEqual(bajados, ['a_grande.png']);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('ninguna pantalla lleva el destello celeste con que Chrome de Android marca cada toque', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ponerMarca(pg, [['marca/assets.json'], ['marca/logo.png', 100], ['marca/descargas/redes.png', 1080]]);
  const ficha = '/productos/mani-tostado';
  for (const r of ['/imprimir', '/productos', ficha, `${ficha}/datos`, `${ficha}/lleva`, '/colores', '/codigos', '/nuevo', '/ajustes', '/ajustes/impresora', '/logo/ajustes', '/cargar', '/enviar']) {
    await ir(r);
    await pg.waitForTimeout(200);
    const [tocables, conDestello] = await pg.evaluate(() => {
      const todos = [...document.querySelectorAll('body, body *')];
      return [todos.filter((e) => e.tagName === 'BUTTON').length,
        todos.filter((e) => getComputedStyle(e).webkitTapHighlightColor !== 'rgba(0, 0, 0, 0)').map((e) => e.outerHTML.slice(0, 90))];
    });
    assert.ok(tocables > 0, r);
    assert.deepEqual(conDestello, [], r);
  }
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('logo: al tocar la imagen se ve en grande, entera y con su propia forma', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await ponerMarca(pg, [['marca/assets.json'], ['marca/logo.png', 100], ['marca/descargas/imprenta.png', 2400, 2100], ['marca/descargas/redes.png', 1080]]);
  await ir('/logo/ajustes');
  const forma = (i) => i.evaluate((e) => [e.naturalWidth, e.naturalHeight, e.clientWidth / e.clientHeight]);
  for (const [uso, w, h] of [['Para la imprenta', 1600, 1400], ['Para redes sociales', 1080, 1080]]) {   // la grande, achicada
    const abre = pg.getByRole('button', { name: `Ver en grande: ${uso}` }), visor = pg.getByRole('dialog', { name: uso });
    await abre.locator('img').waitFor();
    const cierres = [() => visor.getByRole('button', { name: 'Cerrar' }).tap(), () => pg.keyboard.press('Escape'), () => pg.touchscreen.tap(20, 760)];
    for (const cerrar of cierres) {
      await abre.tap();
      const grande = visor.getByRole('img', { name: 'Logo de Frutos Demo' });
      await grande.waitFor();
      for (const i of [abre.locator('img'), grande]) {
        const [nw, nh, razon] = await forma(i);
        assert.deepEqual([nw, nh], [w, h], uso);
        assert.ok(Math.abs(razon - w / h) < 0.02, `${uso}: ${razon}`);
      }
      const b = await caja(grande), v = await caja(visor);
      assert.ok(Math.abs(b.width - 360) < 1 && v.width === 360 && v.height === 780, `${b.width} en ${v.width} × ${v.height}`);
      await cerrar();
      await visor.waitFor({ state: 'detached' });
      // La página sigue ahí y el foco vuelve a la imagen que se tocó
      assert.deepEqual([await pg.evaluate(() => location.hash), await abre.evaluate((e) => e === document.activeElement)], ['#/logo/ajustes', true]);
    }
  }
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('la etiqueta va entera en «Así salen las hojas» y el verde de una fila elegida respeta las esquinas', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'almendras-chocolate': { n: 1, peso: 50, variante: {} } }));
  const fila = pg.locator('.item.si');
  await fila.waitFor();
  assert.equal(await fila.evaluate((e) => getComputedStyle(e).borderTopLeftRadius), '12.5px');
  await ir('/imprimir/revisar');
  // La línea de corte cae en el filo del recorte: a ciertos anchos, el recorte redondeado la borraba
  assert.equal(await pg.locator('.hoja .etq-escala').first().evaluate((e) => getComputedStyle(e).overflow), 'visible');
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('un texto que la norma no permite: es lo primero en la lista, en el producto y al imprimir, y se quita ahí mismo', { skip, timeout: 90_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const poner = (id, cambios) => pg.evaluate(async ([id, cambios]) => {
    const p = { ...structuredClone(window.__etiquetas.estado.products.get(id)), ...cambios };
    await window.__etiquetas.importar([{ ruta: `products/${id}.json`, contenido: p }]);
  }, [id, cambios]);
  // Le falta también el origen: antes ese aviso tapaba al del texto
  await poner('mani-sin-origen', { highlight: ['TOSTADO, NO FRITO', 'SIN AZÚCAR AÑADIDA'] });
  const dice = /^La etiqueta dice «SIN AZÚCAR AÑADIDA»\. Con esa frase, la norma exige otra que la etiqueta no trae/;
  await ir('/productos');
  await pg.getByRole('button', { name: 'Revisar Maní sin origen' }).click();
  const items = pg.locator('#rev-productos-mani-sin-origen .rev-item');
  assert.match(await items.nth(0).locator('p').innerText(), dice);
  assert.match(await items.nth(1).locator('p').innerText(), /^Falta el país de origen/);
  await ir('/productos/mani-sin-origen');
  const notas = pg.locator('main .nota');
  await notas.first().waitFor();
  assert.equal(await notas.count(), 1);
  assert.match(await notas.first().locator('.tx').innerText(), dice);

  // Al imprimir nombra el producto; se quita ese texto (el otro destacado sigue) y se puede deshacer
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'mani-sin-origen': { n: 1, peso: 100, variante: {} } }));
  await ir('/imprimir/revisar');
  const aviso = notas.filter({ hasText: 'La etiqueta de Maní sin origen dice «SIN AZÚCAR AÑADIDA».' });
  await aviso.waitFor();
  assert.match(await notas.first().innerText(), /SIN AZÚCAR AÑADIDA/);
  const enEtiqueta = () => pg.evaluate(async () => (await window.__etiquetas.vistaPrevia('mani-sin-origen', { peso: 100, variante: {} })).html.includes('SIN AZÚCAR AÑADIDA'));
  assert.equal(await enEtiqueta(), true);
  await aviso.getByRole('button', { name: 'Quitar ese texto' }).click();
  await aviso.waitFor({ state: 'detached' });
  assert.deepEqual((await ficha(pg, 'mani-sin-origen')).highlight, ['TOSTADO, NO FRITO']);
  assert.equal(await enEtiqueta(), false);
  await pg.getByRole('button', { name: 'Deshacer' }).click();
  await aviso.waitFor();
  assert.deepEqual((await ficha(pg, 'mani-sin-origen')).highlight, ['TOSTADO, NO FRITO', 'SIN AZÚCAR AÑADIDA']);

  // Con «Destacado: No va» el texto no sale en la etiqueta: tampoco el aviso
  await poner('mani-sin-origen', { label_parts: { highlight: false } });
  await aviso.waitFor({ state: 'detached' });

  // En el nombre (y en la descripción, que sale de él) es un solo aviso y se cambia el nombre
  await poner('mani-tostado', { product_name: 'Maní sin azúcar añadida', description: ['MANÍ SIN', 'AZÚCAR AÑADIDA', 'SIN AZÚCAR AÑADIDA'] });
  await ir('/productos/mani-tostado/datos');
  await notas.first().waitFor();
  assert.equal(await notas.filter({ hasText: 'La etiqueta dice' }).count(), 1);
  await notas.first().getByRole('button', { name: 'Cambiar nombre' }).click();
  await pg.getByRole('heading', { name: 'Cambiar nombre' }).waitFor();
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('enviar a la empresa: la app dev manda y la de producción lo guarda sola, sin perder lo que allá decidieron', { skip, timeout: 120_000 }, async () => {
  const conDatos = (p, id, product_name, x = {}) => ({ ...structuredClone(p), id, product_name, description: [product_name.toUpperCase()], ...x });
  const mani = (l) => l.find((p) => p.id === 'mani-tostado');
  const pasas = (l) => l.find((p) => p.id === 'pasas-con-aceite');
  // En dev, la chía ya tiene sus datos y hay un producto nuevo; en la app de la empresa, la chía está sin datos (con su peso,
  // su código y su color), el maní tiene otro nombre y el té, que en dev está sin datos, tiene los suyos
  const dev = await abrir({ entorno: 'dev', cambiar: (l) => [...l.filter((p) => p.id !== 'chia'),
    conDatos(mani(l), 'chia', 'Chía', { ring_color: '#D9822B', highlight: [], last_print: { net_weight_g: 100, variant: {} } }),
    conDatos(pasas(l), 'uvas', 'Uvas nuevas', { ring_color: mani(l).ring_color }),
    conDatos(mani(l), 'quinoa', 'Quinoa', { reading: { id: 'prueba', date: '2026-12-24' } })] });
  const propio = { ring_color: '#3B6EA5', presentations: [{ net_weight_g: 250, container: 'kraft_pouch', barcode: '2000000000060', barcode_source: 'own' }] };
  const deLaEmpresa = (l) => [...l, { ...l.find((p) => p.id === 'chia'), id: 'quinoa', product_name: 'Quinoa' }].map((p) => (p.id === 'chia' ? { ...p, ...propio } : p.id === 'mani-tostado' ? { ...p, product_name: 'Maní de la casa' }
    : p.id === 'fantasia' ? conDatos(mani(l), 'fantasia', 'Té de fantasía') : p));
  const poner = (x, ruta, contenido) => x.pg.evaluate(([ruta, contenido]) => window.__etiquetas.importar([{ ruta, contenido }]), [ruta, contenido]);
  const fila = (nombre) => dev.pg.locator('.opcion', { hasText: nombre });
  const casilla = (nombre) => fila(nombre).getByRole('checkbox');
  const grupo = (titulo) => dev.pg.locator('section.grupo', { hasText: titulo });
  const boton = (n) => dev.pg.getByRole('button', { name: n });
  let empresa;
  /** Abre de nuevo la app de la empresa (así recoge) y espera que publique lo que tiene. */
  const abrirEmpresa = async () => {
    const publicado = empresa.pg.waitForResponse('**/api/envios/resumen');
    await empresa.pg.reload();
    await publicado;
  };
  const enviarEn = async (n) => {
    await boton(new RegExp(`^Enviar ${n}$`)).click();
    await dev.pg.getByText(n === 1 ? 'Quedó en camino.' : `${n} quedaron en camino.`).waitFor();
  };
  const verEnviar = async () => { await dev.ir('/ajustes'); await boton(/^Enviar a producción/).click(); await dev.pg.getByRole('heading', { name: 'Enviar a producción' }).waitFor(); };

  // 1. La app de la empresa todavía no dice qué tiene (con la v0.11 no lo hace): se puede enviar igual, y allá solo se completa
  //    lo que está sin datos
  await verEnviar();
  await dev.pg.getByText('Todavía no se sabe qué hay allá').waitFor();
  await fila('Té de fantasía').getByText('Aquí no tiene datos.').waitFor();
  // Lo que se cambió en dev puede ser una prueba: no viene marcado y lo dice
  await fila('Quinoa').getByText('Aquí le escribiste o leíste datos: revisa que no sea una prueba.').waitFor();
  const cuantos = await dev.pg.getByRole('checkbox', { checked: true }).count();
  assert.ok(cuantos > 5 && await casilla('Maní tostado').isChecked() && !(await casilla('Quinoa').isChecked()));
  await enviarEn(cuantos);
  await dev.pg.getByText(`En camino (${cuantos})`).waitFor();
  assert.equal(await dev.pg.getByRole('checkbox').count(), 1);

  empresa = await abrir({ entorno: 'produccion', cambiar: deLaEmpresa });
  await empresa.pg.getByText('Llegaron los datos de Chía.').waitFor();
  const chia = await ficha(empresa.pg, 'chia');
  assert.deepEqual([chia.status, chia.ring_color, chia.presentations, chia.last_print, chia.nutrition.per_100g.energy_kcal.value > 0],
    ['active', propio.ring_color, propio.presentations, undefined, true]);
  assert.equal((await ficha(empresa.pg, 'mani-tostado')).product_name, 'Maní de la casa');
  assert.equal((await ficha(empresa.pg, 'fantasia')).status, 'active');
  assert.equal(await ficha(empresa.pg, 'uvas'), undefined);
  // En producción no están «Cargar fichas» ni «Enviar a producción», tampoco por su dirección
  await empresa.ir('/ajustes');
  await empresa.pg.getByRole('heading', { name: 'Ajustes' }).waitFor();
  assert.equal(await empresa.pg.getByRole('button', { name: /^(Enviar a|Cargar)/ }).count(), 0);
  for (const r of ['/enviar', '/cargar']) {
    await empresa.ir(r);
    await empresa.pg.getByRole('heading', { name: 'Imprimir etiquetas' }).waitFor();
  }
  await empresa.ir('/imprimir');

  // 2. Ahora se sabe qué hay allá. Con un logo, dos cambios y una mezcla que usa el producto nuevo
  await ponerMarca(dev.pg, [['marca/assets.json'], ['marca/logo.png', 100], ['marca/descargas/redes.png', 1080]]);
  await ponerMarca(empresa.pg, [['marca/assets.json'], ['marca/logo.png', 100]]);
  await poner(empresa, 'pedidos/mani-sin-origen.json', { id: 'mani-sin-origen', nombre: 'Maní sin origen', fecha: '2026-12-20T12:00:00.000Z', motivo: 'origen' });
  await abrirEmpresa();
  const sinOrigen = await ficha(dev.pg, 'mani-sin-origen');
  await poner(dev, 'products/mani-sin-origen.json', { ...sinOrigen, composition: { ...sinOrigen.composition, country_of_origin: 'Chile' } });
  const mezcla = await ficha(dev.pg, 'mezcla-demo');
  await poner(dev, 'products/mezcla-demo.json', { ...mezcla, recipe: { components: [{ product: 'mani-tostado', g_per_100g: 60 }, { product: 'uvas', g_per_100g: 40 }] } });
  await verEnviar();
  await dev.pg.getByText(/^Esto es lo que había allá el .*\(Cuenta local\)\.$/).waitFor();
  assert.equal(await dev.pg.getByText(/^En camino \(/).count(), 0);
  // Lo que aquí está sin datos no se ofrece si allá los tiene (el té)
  assert.deepEqual([await fila('Chía').count(), await fila('Té de fantasía').count(), await casilla('redes.png').isChecked(), await casilla('Maní tostado').isChecked()], [0, 0, true, false]);
  const distintos = grupo('Allá son distintos (3)');
  await distintos.getByText('Allá se llama «Maní de la casa».').waitFor();
  await distintos.getByText('Cambia: ingredientes, alérgenos u origen.').waitFor();
  await grupo('Allá no están (1)').getByText('Uvas nuevas').waitFor();
  // La mezcla lleva consigo el ingrediente que allá no está
  await casilla('Mezcla demo').check();
  assert.deepEqual([await casilla('Uvas nuevas').isChecked(), await casilla('Uvas nuevas').isDisabled()], [true, true]);
  await casilla('Maní sin origen').check();
  await casilla('Maní tostado').check();
  await enviarEn(5);

  // 3. Mientras tanto, en la app de la empresa cambian el maní: eso no se pierde
  const deLaCasa = await ficha(empresa.pg, 'mani-tostado');
  await poner(empresa, 'products/mani-tostado.json', { ...deLaCasa, composition: { ...deLaCasa.composition, country_of_origin: 'Perú' } });
  await abrirEmpresa();
  await empresa.pg.getByText('Llegaron los datos de 3 productos. Hay un logo nuevo en Ajustes.').waitFor();
  assert.deepEqual((await ficha(empresa.pg, 'mani-tostado')).composition.country_of_origin, 'Perú');
  assert.equal((await ficha(empresa.pg, 'mani-sin-origen')).composition.country_of_origin, 'Chile');
  assert.equal(await empresa.pg.evaluate(() => window.__etiquetas.estado.pedidos.size), 0);   // el pedido quedó resuelto
  assert.equal((await ficha(empresa.pg, 'mezcla-demo')).recipe.components[1].product, 'uvas');
  const uvas = await ficha(empresa.pg, 'uvas');
  // El producto nuevo no repite allá el código ni el color de otro
  assert.equal(uvas.presentations[0].barcode, null);
  assert.ok(uvas.ring_color && uvas.ring_color !== deLaCasa.ring_color);
  assert.deepEqual(await empresa.pg.evaluate(() => window.__etiquetas.estado.marca.descargas), ['descargas/redes.png']);

  // 4. El maní sigue pendiente aquí. Cancelar lo devuelve a la lista; enviado con lo que hay allá ahora, sí se reemplaza
  await verEnviar();
  await grupo('Allá son distintos (1)').waitFor();
  await casilla('Maní tostado').check();
  await casilla('Quinoa').check();
  await enviarEn(2);
  await dev.pg.getByText('En camino (2)').click();
  await boton('Cancelar el envío de Maní tostado').click();
  await dev.pg.getByText('Envío cancelado.').waitFor();
  await enviarEn(1);
  await abrirEmpresa();
  await empresa.pg.getByText('Llegaron los datos de 2 productos.').waitFor();
  assert.equal((await ficha(empresa.pg, 'mani-tostado')).product_name, 'Maní tostado');
  await verEnviar();
  await dev.pg.getByText('No hay nada por enviar.').waitFor();
  assert.deepEqual([...dev.errores, ...empresa.errores], []);
  await dev.ctx.close();
  await empresa.ctx.close();
});

test('envíos con problemas: sin respuesta, un envío que falla, sin espacio en el servidor y archivos malos', { skip, timeout: 120_000 }, async () => {
  const dev = await abrir({ entorno: 'dev' });
  const { pg } = dev;
  const boton = (n) => pg.getByRole('button', { name: n });
  const marcados = () => pg.getByRole('checkbox', { checked: true }).count();
  await pg.route('**/api/envios/estado', (r) => r.fulfill({ contentType: 'application/json', body: '{"disponible":false,"envios":[],"resumen":null}' }));
  await dev.ir('/enviar');
  await pg.getByText('El servidor todavía no tiene dónde dejar los envíos').waitFor();
  await pg.unroute('**/api/envios/estado');
  await pg.route('**/api/envios/estado', (r) => r.abort());
  await dev.ir('/productos');
  await dev.ir('/enviar');
  await pg.getByText('El servidor no respondió. Revisa la conexión.').waitFor();
  await pg.unroute('**/api/envios/estado');
  await pg.route('**/api/envios/estado', async (r) => {   // como si la app de la empresa todavía no dijera qué tiene
    const x = await (await r.fetch()).json();
    await r.fulfill({ json: { ...x, resumen: null } });
  });
  await boton('Intentar de nuevo').click();
  await pg.getByText('Todavía no se sabe qué hay allá').waitFor();

  // Falla después del segundo: lo enviado queda en camino y el resto, marcado para intentarlo de nuevo
  const total = await marcados();
  let van = 0;
  await pg.route('**/api/envios/enviar?**', (r) => (++van > 2 ? r.fulfill({ status: 500, body: '{}' }) : r.continue()));
  await boton(`Enviar ${total}`).click();
  await pg.getByText('No se pudo enviar todo: 2 quedaron en camino. Revisa la conexión e inténtalo de nuevo.').waitFor();
  assert.equal(await marcados(), total - 2);
  await pg.unroute('**/api/envios/enviar?**');
  await boton(`Enviar ${total - 2}`).dblclick();   // dos toques seguidos: se manda una vez
  await pg.getByText(`${total - 2} quedaron en camino.`).waitFor();
  await pg.getByText(`En camino (${total})`).waitFor();

  // Un archivo dañado y otro que dice ser otro producto: no se guardan ni dejan trabada la fila
  await pg.evaluate(async () => {
    for (const [ruta, nombre, cuerpo] of [['products/chia.json', 'Chía', '{'], ['products/fantasia.json', 'Té de fantasía', '{"id":"otro","product_name":"Otro"}']]) {
      await fetch(`/api/envios/enviar?${new URLSearchParams({ ruta, nombre })}`, { method: 'POST', body: cuerpo });
    }
  });
  const empresa = await abrir({ entorno: 'produccion' });
  const enCamino = () => pg.evaluate(async () => (await (await fetch('/api/envios/estado', { method: 'POST' })).json()).envios.length);
  for (const fin = Date.now() + 10_000; await enCamino() && Date.now() < fin;) await pg.waitForTimeout(100);
  assert.equal(await enCamino(), 0);
  assert.deepEqual([(await ficha(empresa.pg, 'chia')).status, (await ficha(empresa.pg, 'fantasia')).status], ['pending', 'pending']);
  assert.equal(await empresa.pg.getByText('Llegaron').count(), 0);

  // Solo se pregunta en las listas (no mientras se revisa o se escribe) y, si el servidor falla, la app sigue igual
  let preguntas = 0;
  await empresa.pg.route('**/api/envios/**', (r) => { preguntas++; return r.fulfill({ status: 500, body: '{}' }); });
  await empresa.ir('/productos/chia/datos');
  await empresa.pg.reload();
  await empresa.pg.getByRole('heading', { name: 'Datos del producto' }).waitFor();
  await empresa.pg.waitForTimeout(500);
  assert.equal(preguntas, 0);
  await empresa.ir('/productos');
  await empresa.pg.getByRole('heading', { name: 'Productos' }).waitFor();
  for (const fin = Date.now() + 10_000; !preguntas && Date.now() < fin;) await pg.waitForTimeout(100);
  assert.equal(preguntas, 1);
  assert.equal(await empresa.pg.locator('.barra').count(), 0);
  assert.deepEqual([...dev.errores, ...empresa.errores], []);
  await dev.ctx.close();
  await empresa.ctx.close();
});

// ---- 25-12-2026 (decisiones-3 (80)) ----
/** Un .zip para elegirlo en la app. archivos: { ruta: objeto o texto }. */
const zipCon = (archivos, name = 'Fichas.zip') => ({ name, mimeType: 'application/zip',
  buffer: Buffer.from(makeZip(Object.entries(archivos).map(([ruta, x]) => ({ name: ruta, data: typeof x === 'string' ? x : JSON.stringify(x) })))) });
const elegirArchivo = (pg, archivo) => pg.locator('input[type=file]').setInputFiles(archivo);

test('cargar fichas: muestra qué trae el .zip antes de guardar, no pisa lo escrito aquí y se puede deshacer', { skip, timeout: 60_000 }, async () => {
  const conDatos = (p, x) => ({ ...structuredClone(p), ...x });
  let mani;
  const { ctx, pg, ir, errores } = await abrir({ entorno: 'dev', cambiar: (l) => {
    mani = l.find((p) => p.id === 'mani-tostado');
    // Aquí el maní ya se imprimió, a la quinoa le leyeron datos y el té tiene los suyos
    return [...l.filter((p) => p !== mani && p.id !== 'fantasia'), conDatos(mani, { last_print: { net_weight_g: 100, variant: {} } }),
      conDatos(mani, { id: 'quinoa', product_name: 'Quinoa', reading: { id: 'prueba', date: '2026-12-24' } }), conDatos(mani, { id: 'fantasia', product_name: 'Té de fantasía' })];
  } });
  const fila = (nombre) => pg.locator('.opcion', { hasText: nombre });
  const casilla = (nombre) => fila(nombre).getByRole('checkbox');
  const grupo = (titulo) => pg.locator('section.grupo', { hasText: titulo });
  const boton = (n) => pg.getByRole('button', { name: n });
  const deArchivo = { ...mani, ring_color: '#3B6EA5', presentations: [{ net_weight_g: 50, container: 'small_pouch', barcode: null, barcode_source: null }, ...mani.presentations],
    composition: { ...mani.composition, country_of_origin: 'Perú' } };
  const chia = conDatos(mani, { id: 'chia', product_name: 'Chía', description: ['CHÍA'] });
  const archivos = {
    'products/chia.json': chia,
    'products/chia (1).json': chia,                       // repetida
    'products/mani-tostado.json': deArchivo,
    'products/uvas.json': conDatos(mani, { id: 'uvas', product_name: 'Uvas nuevas' }),
    'products/quinoa.json': conDatos(mani, { id: 'quinoa', product_name: 'Quinoa real' }),
    'products/fantasia.json': { format_version: 1, id: 'fantasia', type: 'simple', status: 'pending', product_name: 'Té de fantasía', description: ['TÉ'], presentations: mani.presentations },
    'products/pistachos-salados.json': await ficha(pg, 'pistachos-salados'),   // igual a la de aquí
    'products/rota.json': '{', 'products/otra.json': { id: 'otra' },
    'products/imposible.json': conDatos(mani, { id: 'imposible', product_name: 'Imposible', composition: { ...mani.composition, ingredients: 5 } }),
    'company.json': { brand: 'Otra empresa' }, 'marca/assets.json': {}, '__MACOSX/products/._chia.json': 'x',
  };

  // Solo en Ajustes, y solo en esta copia
  await ir('/productos');
  await pg.getByRole('heading', { name: 'Productos' }).waitFor();
  assert.equal(await boton(/^(Cargar fichas|Enviar a)/).count(), 0);
  await ir('/ajustes');
  await pg.getByRole('heading', { name: 'Solo en Etiquetas' }).waitFor();
  await boton(/^Cargar fichas/).click();
  await pg.getByRole('heading', { name: 'Cargar fichas' }).waitFor();
  await elegirArchivo(pg, zipCon(archivos));
  await pg.getByText('Fichas.zip trae 6 fichas.').waitFor();
  await pg.getByText('4 archivos no se pueden usar y no se cargan.').waitFor();
  await pg.getByText('Ver el detalle').click();
  assert.match(await pg.locator('.detalle p').innerText(), /^chia \(1\)\.json: su producto viene repetido · rota\.json: no se puede leer · otra\.json: no es la ficha de un producto · imposible\.json: la app no puede armar su etiqueta \(.+\)$/);
  await pg.getByText('Trae además 2 archivos que no son fichas: no se cargan.').waitFor();
  await pg.getByText('1 producto ya está igual aquí.').waitFor();

  await grupo('Aquí están sin datos (1)').getByText('Chía').waitFor();
  await grupo('Aquí no están (1)').getByText('Uvas nuevas').waitFor();
  await grupo('Aquí son distintos (3)').waitFor();
  await fila('Maní tostado').getByText('Cambia: ingredientes, alérgenos u origen · pesos o códigos de barras · color del aro.').waitFor();
  await fila('Quinoa real').getByText('Aquí se llama «Quinoa».').waitFor();
  await fila('Quinoa real').getByText('Aquí le escribiste o leíste datos: si lo cargas, se reemplazan.').waitFor();
  await fila('Té de fantasía').getByText('En el archivo viene sin datos: si lo cargas, se pierden los de aquí.').waitFor();
  const marcas = async () => Object.fromEntries(await Promise.all(['Chía', 'Maní tostado', 'Uvas nuevas', 'Quinoa real', 'Té de fantasía'].map(async (n) => [n, await casilla(n).isChecked()])));
  assert.deepEqual(await marcas(), { Chía: true, 'Maní tostado': true, 'Uvas nuevas': true, 'Quinoa real': false, 'Té de fantasía': false });
  // Ver qué trae no guarda nada
  assert.deepEqual([(await ficha(pg, 'chia')).status, await ficha(pg, 'uvas')], ['pending', undefined]);

  await boton('Cargar 3 fichas').dblclick();   // dos toques seguidos: se carga una vez
  await pg.getByText('Se cargaron 3 fichas.').waitFor();
  const aqui = await ficha(pg, 'mani-tostado');
  assert.deepEqual([aqui.composition.country_of_origin, aqui.ring_color, aqui.presentations.length, aqui.last_print], ['Perú', '#3B6EA5', mani.presentations.length + 1, { net_weight_g: 100, variant: {} }]);
  assert.deepEqual([(await ficha(pg, 'chia')).status, (await ficha(pg, 'uvas')).product_name, (await ficha(pg, 'quinoa')).product_name], ['active', 'Uvas nuevas', 'Quinoa']);
  const pendiente = (id) => pg.evaluate(async (i) => { const { bd } = await import('/app/js/datos/bd.js'); return (await bd.leer(`f:products/${i}.json`))?.pendiente; }, id);
  assert.deepEqual([await pendiente('uvas'), await pendiente('mani-tostado'), await pendiente('quinoa')], [true, true, false]);   // solo lo cargado sube a OneDrive
  assert.equal((await pg.evaluate(() => window.__etiquetas.estado.company)).brand, 'Frutos Demo');
  await pg.getByText('4 productos ya están iguales aquí.').waitFor();
  assert.equal(await boton('Elige qué cargar').getAttribute('aria-disabled'), 'true');

  await boton('Deshacer').click();
  await grupo('Aquí no están (1)').waitFor();
  assert.deepEqual([(await ficha(pg, 'chia')).status, await ficha(pg, 'uvas'), (await ficha(pg, 'mani-tostado')).composition.country_of_origin], ['pending', undefined, mani.composition.country_of_origin]);

  // Todo cargado: lo que sigue es enviarlo a producción
  await casilla('Quinoa real').check();
  await casilla('Té de fantasía').check();
  await boton('Cargar 5 fichas').click();
  await pg.getByText('Todo lo del archivo ya está aquí. Revísalo en Productos antes de enviarlo.').waitFor();
  assert.deepEqual([(await ficha(pg, 'quinoa')).reading, (await ficha(pg, 'fantasia')).status], [undefined, 'pending']);
  await boton('Enviar a producción').click();
  await pg.getByRole('heading', { name: 'Enviar a producción' }).waitFor();
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('cargar fichas: un archivo que no sirve lo dice y deja elegir otro; las fichas pueden venir sueltas en el .zip', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir({ entorno: 'dev' });
  const alerta = pg.getByRole('alert');
  await ir('/cargar');
  await elegirArchivo(pg, { name: 'foto.zip', mimeType: 'application/zip', buffer: Buffer.from('no soy un zip') });
  await alerta.getByText('No se pudo abrir ese archivo. Elige el .zip con las fichas.').waitFor();
  await elegirArchivo(pg, zipCon({ 'marca/logo.png': 'x' }));
  await alerta.getByText('Ese archivo no trae fichas de productos. Elige otro.').waitFor();
  const mani = await ficha(pg, 'mani-tostado');
  await elegirArchivo(pg, zipCon({ 'Fichas/uvas.json': { ...mani, id: 'uvas', product_name: 'Uvas nuevas' } }, 'Fichas de prueba.zip'));
  await pg.getByText('Fichas de prueba.zip trae 1 ficha.').waitFor();
  assert.equal(await alerta.count(), 0);
  await pg.getByRole('button', { name: 'Cargar 1 ficha' }).click();
  await pg.getByText('Se cargó 1 ficha.').waitFor();
  // Con otro archivo se parte de nuevo: vienen marcadas las suyas
  await elegirArchivo(pg, zipCon({ 'chia.json': { ...mani, id: 'chia', product_name: 'Chía' }, 'mala.json': '[]' }));
  await pg.getByText('Un archivo no se puede usar y no se carga.').waitFor();
  await pg.getByRole('button', { name: 'Cargar 1 ficha' }).waitFor();
  assert.deepEqual([await pg.getByRole('checkbox').count(), await pg.getByRole('checkbox', { checked: true }).count()], [1, 1]);
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('apenas se ve una pantalla, la app ya responde: no se pierde un toque ni una tecla', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  // Un toque en el instante en que aparece la primera pantalla (antes de que el navegador la dibuje)
  const otra = await ctx.newPage();
  await otra.addInitScript(() => {
    const m = new MutationObserver(() => { if (document.querySelector('h1')) { m.disconnect(); location.hash = '/productos'; } });
    m.observe(document, { childList: true, subtree: true });
  });
  await otra.goto(URL_APP);
  await otra.getByRole('heading', { name: 'Productos' }).waitFor({ timeout: 5000 });
  await otra.close();

  // Un teléfono lento: lo que corre después de dibujar llega recién cuando la persona ya está en el campo
  await pg.evaluate(() => {
    const tarde = [], cuadro = window.requestAnimationFrame, reloj = window.setTimeout;
    window.requestAnimationFrame = (f) => { tarde.push(f); return 0; };
    window.setTimeout = (f, ms, ...x) => (ms === 100 ? 0 : reloj(f, ms, ...x));   // lo que espera Preact si no hay cuadro
    window.__alDia = () => { window.requestAnimationFrame = cuadro; window.setTimeout = reloj; tarde.splice(0).forEach((f) => f(0)); };
  });
  await ir('/nuevo/nombre');
  const campo = pg.getByLabel('Nombre del producto');
  await campo.fill('Nueces pecanas');
  await pg.evaluate(async () => { window.__alDia(); await new Promise((r) => setTimeout(r, 50)); });
  await pg.keyboard.press('Enter');   // sigue en el campo: nadie le quitó el foco
  await pg.getByRole('heading', { name: 'Nueces pecanas' }).waitFor({ timeout: 5000 });
  assert.deepEqual(errores, []);
  await ctx.close();
});

test('si un producto ya no está, nada queda trabado: la mezcla que lo llevaba se puede revisar y su pantalla lo dice', { skip, timeout: 60_000 }, async () => {
  const { ctx, pg, ir, errores } = await abrir();
  const titulo = (name) => pg.getByRole('heading', { name }).waitFor();
  await ir('/productos/mani-tostado/eliminar');
  await pg.getByRole('button', { name: 'Eliminar producto' }).click();
  await pg.getByText('Se eliminó «Maní tostado».').waitFor();
  // Antes, «Revisar e imprimir» no hacía nada con una mezcla a la que le faltaba un ingrediente
  await pg.evaluate(() => window.__etiquetas.guardarSeleccion({ 'mezcla-demo': { n: 1, peso: 150, variante: {} } }));
  await ir('/imprimir');
  await pg.getByRole('button', { name: /^Revisar e imprimir/ }).click();
  await titulo('Revisa antes de imprimir');
  await pg.getByText(/^La etiqueta de Mezcla demo no cumple la norma: faltan los ingredientes/).waitFor();
  await pg.getByRole('button', { name: 'Armar la receta' }).click();
  await titulo('Receta de Mezcla demo');
  // Desaparece con su pantalla abierta (lo borraron en OneDrive): antes quedaba en blanco
  await ir('/imprimir/peso/pasas-con-aceite');
  await titulo('Pasas');
  await pg.evaluate(async () => { const a = await import('/app/js/datos/almacen.js'); await a.borrarArchivo('products/pasas-con-aceite.json'); await a.cargar(); });
  await titulo('Este producto ya no está');
  await ir('/codigos/0000000000000/pasar/mani-tostado');
  await titulo('Este producto ya no está');
  assert.deepEqual(errores, []);
  await ctx.close();
});
