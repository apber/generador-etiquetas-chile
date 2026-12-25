// La sincronización con OneDrive (app/js/datos/onedrive.js) en un teléfono emulado, con un OneDrive de mentira que
// contesta como el de verdad (se salta sin Chromium): lo que se borra o cambia de nombre en OneDrive sale de la app, y nada
// de lo que se cambió en el teléfono se pierde (25-12-2026).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const PORT = 8912;
const URL_APP = `http://localhost:${PORT}/app/`;
const CARPETA = 'Empresa Gestión/Etiquetas', GRAPH = 'https://graph.microsoft.com/v1.0';
let nav, servidor, skip = false;
try { const { chromium } = await import('playwright'); nav = await chromium.launch(); } catch { skip = 'sin Chromium'; }

before(async () => {
  if (skip) return;
  servidor = spawn(process.execPath, ['scripts/app-server.mjs'], { cwd: raiz, env: { ...process.env, PORT: String(PORT) } });
  await new Promise((ok, mal) => { servidor.stdout.on('data', ok); servidor.on('exit', () => mal(new Error('el servidor no partió'))); });
});
after(async () => { await nav?.close(); servidor?.kill(); });

/**
 * OneDrive personal, con la forma que documenta Microsoft (driveItem: delta): páginas, todo con id, y lo borrado sin la
 * carpeta en que estaba (parentReference es la raíz y no trae path), sin tamaño y sin marca de contenido (cTag).
 */
class OneDrive {
  constructor() { this.archivos = new Map(); this.rev = 0; this.bajadas = []; this.antesDeResponder = null; this.antesDeBajar = null; this.enLista = (item) => item; }
  poner(ruta, cuerpo) {
    const actual = [...this.archivos.values()].find((a) => a.ruta === ruta && !a.borrado);
    const a = { ...actual, id: actual?.id ?? `ID!${this.archivos.size + 1}`, ruta, cuerpo: Buffer.from(cuerpo), rev: ++this.rev, contenido: this.rev };
    this.archivos.set(a.id, a);
    return a;
  }
  buscar(ruta) { const a = [...this.archivos.values()].find((x) => x.ruta === ruta && !x.borrado); assert.ok(a, `${ruta} no está en OneDrive`); return a; }
  borrar(ruta) { Object.assign(this.buscar(ruta), { borrado: true, rev: ++this.rev }); }
  renombrar(ruta, nueva) { Object.assign(this.buscar(ruta), { ruta: nueva, rev: ++this.rev }); }
  rutas() { return [...this.archivos.values()].filter((a) => !a.borrado).map((a) => a.ruta).sort(); }
  item(a) {
    const [, carpeta, name] = /^(?:(.*)\/)?([^/]+)$/.exec(a.ruta);
    if (a.borrado) return { id: a.id, name, file: {}, deleted: { state: 'deleted' }, parentReference: { driveType: 'personal', id: 'ID!RAIZ' } };
    return { id: a.id, name, size: a.cuerpo.length, file: {}, eTag: `e${a.id}.${a.rev}`, cTag: `c${a.id}.${a.contenido}`,
      parentReference: { driveType: 'personal', id: 'ID!CARPETA', path: `/drive/root:/${encodeURI([CARPETA, carpeta].filter(Boolean).join('/'))}` } };
  }
  /** Los cambios desde una versión (0: la lista completa, que no nombra lo borrado), de a 4 por página. */
  cambios(desde, salto) {
    const todos = [...this.archivos.values()].filter((a) => a.rev > desde && (desde || !a.borrado)).map((a) => this.enLista(this.item(a), a)).filter(Boolean);
    const link = (q) => `${GRAPH}/me/drive/cambios?${new URLSearchParams(q)}`;
    return { value: [{ id: 'ID!CARPETA', name: 'Etiquetas', folder: {} }, ...todos.slice(salto, salto + 4)],
      ...(salto + 4 < todos.length ? { '@odata.nextLink': link({ desde, salto: salto + 4 }) } : { '@odata.deltaLink': link({ desde: this.rev, salto: 0 }) }) };
  }
  async atender(route) {
    const r = route.request(), url = new URL(r.url()), p = decodeURIComponent(url.pathname).replace('/v1.0/me/drive', '');
    const json = (x) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(x) });
    if (p === `/root:/${CARPETA}:/delta` || p === '/cambios') {
      await this.antesDeResponder?.();
      try { return json(this.cambios(Number(url.searchParams.get('desde') ?? 0), Number(url.searchParams.get('salto') ?? 0))); } catch { return route.fulfill({ status: 503 }); }
    }
    const [, id] = /^\/items\/([^/]+)\/content$/.exec(p) ?? [];
    if (id) { await this.antesDeBajar?.(); const a = this.archivos.get(id); this.bajadas.push(a.ruta); return route.fulfill({ contentType: a.ruta.endsWith('.json') ? 'application/json' : 'image/png', body: a.cuerpo }); }
    const [, ruta] = new RegExp(`^/root:/${CARPETA}/(.+?)(:/content)?$`).exec(p);
    if (r.method() === 'DELETE') { this.borrar(ruta); return route.fulfill({ status: 204 }); }
    return json(this.item(this.poner(ruta, r.postDataBuffer())));
  }
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PRODUCTOS = ['almendras-chocolate', 'mani-tostado', 'pasas-con-aceite', 'pistachos-salados'];
function conDatos() {
  const nube = new OneDrive();
  nube.poner('company.json', readFileSync(`${raiz}demo/company.json`));
  for (const id of PRODUCTOS) nube.poner(`products/${id}.json`, readFileSync(`${raiz}demo/products/${id}.json`));
  nube.poner('marca/assets.json', '{ "logo": "logo.png" }');
  // Cada imagen, distinta: «Enviar a producción» las compara por su contenido
  for (const [i, n] of ['logo.png', 'descargas/logo_original.png', 'descargas/logo_redes.png'].entries()) nube.poner(`marca/${n}`, Buffer.concat([PNG, Buffer.from([i])]));
  return nube;
}

/** La app con la cuenta puesta y sus datos ya bajados. */
async function abrir(nube) {
  const ctx = await nav.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ctx.route('**/app/entorno.js', (r) => r.fulfill({ contentType: 'text/javascript',
    body: `export default ${JSON.stringify({ id: 'dev', nombre: 'Etiquetas DEV', version: '0.0.0', api: '', microsoft: { clientId: 'prueba', carpeta: CARPETA } })};` }));
  await ctx.route(`${GRAPH}/**`, (r) => nube.atender(r));
  const pg = await ctx.newPage(), errores = [];
  pg.on('pageerror', (e) => errores.push(String(e)));
  await pg.goto(URL_APP);
  await pg.waitForFunction(() => window.__etiquetas?.estado.listo);
  await pg.evaluate(async () => {
    const { bd } = await import('/app/js/datos/bd.js');
    await bd.guardar('sesion', { access: 'prueba', refresh: 'prueba', vence: Date.now() + 864e5, cuenta: { id: 'x', nombre: 'Prueba' } });
  });
  await pg.reload();
  await pg.getByRole('heading', { name: 'Imprimir etiquetas' }).waitFor();
  const app = { ctx, pg, errores,
    ir: (r) => pg.evaluate((x) => { location.hash = x; }, r),
    /** Espera la sincronización en curso y hace otra: con lo último de OneDrive. */
    sincronizar: () => pg.evaluate(async () => { const o = await import('/app/js/datos/onedrive.js'); await o.sincronizar(); await o.sincronizar(); return o.sinc.estado; }),
    /** Lo que quedó guardado en el teléfono: { ruta: { pendiente, id… } }, sin los contenidos. */
    guardado: () => pg.evaluate(async () => { const { bd } = await import('/app/js/datos/bd.js'); return Object.fromEntries((await bd.todos('f:')).map(([, { ruta, contenido, ...v }]) => [ruta, v])); }),
    /** Cambia el nombre de un producto en el teléfono, como al editarlo. */
    cambiar: (id, nombre) => pg.evaluate(async ([i, n]) => {
      const a = await import('/app/js/datos/almacen.js');
      await a.guardarProducto({ ...(await a.leerArchivo(`products/${i}.json`)), product_name: n });
    }, [id, nombre]),
    cerrar: async () => { assert.deepEqual(errores, []); await ctx.close(); } };
  assert.equal(await app.sincronizar(), 'al_dia');
  assert.deepEqual(Object.keys(await app.guardado()).sort(), nube.rutas());
  return app;
}
const rutaDe = (id) => `products/${id}.json`;

test('un logo borrado en OneDrive ya no sale en «Enviar a producción», aunque lo haya guardado la versión anterior', { skip, timeout: 60_000 }, async () => {
  const nube = conDatos(), app = await abrir(nube), { pg } = app;
  await app.ir('/enviar');
  await pg.getByRole('heading', { name: 'Logos (2)' }).waitFor();
  // Como lo dejó la 0.13.0-beta.1: sin el id de cada archivo y con el borrado ya pasado por alto
  nube.borrar('marca/descargas/logo_original.png');
  await pg.evaluate(async ([link]) => {
    const { bd } = await import('/app/js/datos/bd.js');
    for (const [k, { id, ...v }] of await bd.todos('f:')) await bd.guardar(k, v);
    await bd.guardar('delta', link);
  }, [nube.cambios(nube.rev, 0)['@odata.deltaLink']]);
  const antes = nube.bajadas.length;
  await pg.reload();   // vuelve a abrir en la misma pantalla: espera la sincronización antes de comparar
  await pg.getByRole('heading', { name: 'Logos (1)' }).waitFor();
  assert.equal(await pg.getByText('logo_original.png').count(), 0);
  assert.equal(await pg.getByText('logo_redes.png').count(), 1);
  assert.deepEqual(Object.keys(await app.guardado()).sort(), nube.rutas());
  assert.equal(nube.bajadas.length, antes, 'no vuelve a bajar lo que ya tenía');
  await app.cerrar();
});

test('un producto borrado en OneDrive (o en otro teléfono) sale de la app; uno que se cambió aquí se queda y se vuelve a subir', { skip, timeout: 60_000 }, async () => {
  const nube = conDatos(), app = await abrir(nube), { pg } = app;
  await app.ir('/productos/mani-tostado');
  await pg.getByRole('heading', { name: 'Maní tostado' }).waitFor();
  nube.borrar(rutaDe('mani-tostado'));
  nube.borrar(rutaDe('pasas-con-aceite'));
  await app.cambiar('pasas-con-aceite', 'Pasas cambiadas');
  // Uno que se cambia mientras OneDrive contesta que lo borraron y otro en el instante en que se va a sacar
  nube.borrar(rutaDe('pistachos-salados'));
  nube.borrar(rutaDe('almendras-chocolate'));
  nube.antesDeResponder = async () => {
    nube.antesDeResponder = null;
    await app.cambiar('pistachos-salados', 'Pistachos cambiados');
    await pg.evaluate(async () => {
      const { bd } = await import('/app/js/datos/bd.js'), a = await import('/app/js/datos/almacen.js'), { todos } = bd;
      bd.todos = async (prefijo) => {
        const r = await todos(prefijo);
        if (prefijo === 'f:') { bd.todos = todos; await a.guardarProducto({ ...(await a.leerArchivo('products/almendras-chocolate.json')), product_name: 'Almendras cambiadas' }); }
        return r;
      };
    });
  };
  assert.equal(await app.sincronizar(), 'al_dia');
  assert.deepEqual(nube.rutas().filter((r) => r.startsWith('products/')), ['almendras-chocolate', 'pasas-con-aceite', 'pistachos-salados'].map(rutaDe));
  assert.deepEqual(Object.keys(await app.guardado()).sort(), nube.rutas());
  await app.ir('/productos');
  for (const n of ['Almendras cambiadas', 'Pasas cambiadas', 'Pistachos cambiados']) await pg.getByRole('button', { name: n }).first().waitFor();
  assert.equal(await pg.getByRole('button', { name: 'Maní tostado' }).count(), 0);
  // Lo que se cambia aquí mientras se baja la versión de OneDrive tampoco se pierde: gana lo último, que es esto
  nube.poner(rutaDe('pistachos-salados'), nube.buscar(rutaDe('pistachos-salados')).cuerpo.toString().replace('Pistachos cambiados', 'Pistachos de OneDrive'));
  nube.antesDeBajar = async () => { nube.antesDeBajar = null; await app.cambiar('pistachos-salados', 'Pistachos del teléfono'); };
  assert.equal(await app.sincronizar(), 'al_dia');
  assert.equal(nube.antesDeBajar, null);
  await pg.getByRole('button', { name: 'Pistachos del teléfono' }).first().waitFor();
  assert.match(nube.buscar(rutaDe('pistachos-salados')).cuerpo.toString(), /Pistachos del teléfono/);
  await app.cerrar();
});

test('un archivo que cambia de nombre en OneDrive queda solo con el nuevo; si solo cambian las mayúsculas de su carpeta, no se saca', { skip, timeout: 60_000 }, async () => {
  const nube = conDatos(), app = await abrir(nube);
  const logos = async () => Object.keys(await app.guardado()).filter((r) => /descargas/i.test(r)).sort();
  nube.renombrar('marca/descargas/logo_redes.png', 'marca/descargas/logo_perfil.png');
  assert.equal(await app.sincronizar(), 'al_dia');
  assert.deepEqual(await logos(), ['marca/descargas/logo_original.png', 'marca/descargas/logo_perfil.png']);
  nube.renombrar('marca/descargas/logo_original.png', 'marca/Descargas/logo_original.png');
  assert.equal(await app.sincronizar(), 'al_dia');
  assert.ok((await logos()).includes('marca/descargas/logo_original.png'));
  await app.cerrar();
});

test('nada se da por borrado si falta la carpeta entera, si la lista llega a medias o si OneDrive todavía no muestra lo recién subido', { skip, timeout: 60_000 }, async () => {
  const nube = conDatos(), app = await abrir(nube), { pg } = app;
  // Un producto que está solo en el teléfono (nunca se subió ni está por subirse)
  await pg.evaluate((contenido) => window.__etiquetas.importar([{ ruta: 'products/solo-aqui.json', contenido }]), { id: 'solo-aqui', type: 'simple', status: 'pending', product_name: 'Solo aquí', presentations: [] });
  const todo = Object.keys(await app.guardado()).sort();
  const pedirLista = () => pg.evaluate(async () => { const { bd } = await import('/app/js/datos/bd.js'); await bd.borrar('delta'); });
  // Lo recién subido, que la lista completa todavía no trae
  await pedirLista();
  nube.enLista = (item, a) => (a.ruta === rutaDe('mani-tostado') ? null : item);
  await app.cambiar('mani-tostado', 'Maní cambiado');
  assert.equal(await pg.evaluate(async () => { const o = await import('/app/js/datos/onedrive.js'); await o.sincronizar(); return o.sinc.estado; }), 'al_dia');
  assert.deepEqual(Object.keys(await app.guardado()).sort(), todo);
  // Un archivo sin su carpeta: no se sabe cuál es, y la lista no sirve para dar otros por borrados
  await pedirLista();
  nube.enLista = (item, a) => (a.ruta === rutaDe('mani-tostado') ? { ...item, parentReference: { driveType: 'personal' } } : item);
  assert.equal(await app.sincronizar(), 'al_dia');
  assert.deepEqual(Object.keys(await app.guardado()).sort(), todo);
  // La segunda página de la lista no llega
  await pedirLista();
  nube.enLista = (item, a) => { if (a.ruta === rutaDe('pistachos-salados')) throw new Error('503'); return item; };
  assert.equal(await app.sincronizar(), 'error');
  assert.deepEqual(Object.keys(await app.guardado()).sort(), todo);
  // Borraron la carpeta entera: la copia del teléfono se conserva
  nube.enLista = (item) => item;
  assert.equal(await app.sincronizar(), 'al_dia');
  for (const r of nube.rutas()) nube.borrar(r);
  assert.equal(await app.sincronizar(), 'al_dia');
  assert.deepEqual(Object.keys(await app.guardado()).sort(), todo);
  await app.ir('/productos');
  await pg.getByRole('button', { name: 'Maní cambiado' }).first().waitFor();
  await app.cerrar();
});
