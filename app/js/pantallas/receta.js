// Receta de una mezcla (16-12-2026): la guardada en la ficha o una «solo esta vez» al imprimir (no cambia la ficha). Se
// escriben gramos y la app los pasa a porcentaje. Por ingrediente, la tabla del proveedor viene elegida si existe y se
// puede usar la de internet; ingredientes, alérgenos y origen son siempre los de la ficha.
import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Cab, Btn, Ico, ir, avisar } from '../ui.js';
import { Pantalla } from '../marco.js';
import { estado, useAlmacen, guardarProducto, guardarSeleccion } from '../datos/almacen.js';
import { aPorcentaje, esDeInternet } from '../buscar.js';
import { NoEsta } from './productos.js';
import { enBiblioteca } from './internet.js';
import { porDefecto } from './imprimir.js';
import { referenceTable } from '../../../src/reference/record.js';
import { withRecipe } from '../../../src/app-label.js';

const nombre = (id) => estado.products.get(id)?.product_name ?? id;
const num = (v) => String(v).replace('.', ',');
const leerNum = (x) => { const n = Number(String(x).replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
/** «35 % Almendras, 35 % Pasas rubias, 30 % Maní sin sal». */
export const textoReceta = (r) => (r?.components ?? []).map((c) => `${num(Math.round(c.g_per_100g * 10) / 10)} % ${nombre(c.product)}`).join(', ');

/** Editor. botones(hacer): hacer(accion) revisa la receta y, si está bien, llama accion({ components }). */
function Editor({ receta, botones }) {
  const [filas, setFilas] = useState(() => (receta?.components ?? []).map((c) => ({ ...c, g: num(c.g_per_100g) })));
  const [error, setError] = useState(null);   // { id, texto }
  const [conTabla, setConTabla] = useState({});   // producto → alimento de la biblioteca que le sirve de tabla de internet
  useEffect(() => {
    (async () => {
      const m = {};
      for (const f of filas) {
        const p = estado.products.get(f.product);
        if (p && !esDeInternet(p) && !p.nutrition_reference) m[f.product] = await enBiblioteca(p.product_name);
      }
      setConTabla(m);
    })();
  }, [filas.map((f) => f.product).join()]);
  const pct = aPorcentaje(filas.map((f) => leerNum(f.g)));
  const cambiar = (id, x) => { setFilas(filas.map((f) => (f.product === id ? { ...f, ...x } : f))); setError(null); };
  const puestos = new Set(filas.map((f) => f.product));
  const opciones = [...estado.products.values()].filter((p) => p.type === 'simple' && Object.keys(p.nutrition?.per_100g ?? {}).length > 0 && !puestos.has(p.id))
    .sort((a, b) => a.product_name.localeCompare(b.product_name, 'es'));
  const hacer = async (accion) => {
    if (filas.length < 2) { setError({ texto: T.receta.faltan }); return; }
    const mala = filas.find((f) => !leerNum(f.g));
    if (mala) { setError({ id: mala.product, texto: T.receta.sinGramos(nombre(mala.product)) }); document.getElementById(`g-${mala.product}`)?.focus(); return; }
    const components = filas.map(({ g, table, ...c }, i) => ({ ...c, g_per_100g: pct[i], ...(table === 'reference' ? { table } : {}) }));
    // La tabla de internet elegida queda guardada en la ficha del ingrediente, junto a la del proveedor
    for (const c of components) {
      const p = estado.products.get(c.product);
      if (c.table === 'reference' && !p.nutrition_reference && conTabla[c.product]) await guardarProducto({ ...p, nutrition_reference: referenceTable(conTabla[c.product], new Date().toISOString().slice(0, 10)) });
    }
    await accion({ components });
  };
  return html`
    <p>${T.receta.intro}</p>
    ${filas.length > 0 && html`<ul class="tarjeta lista">${filas.map((f, i) => {
      const p = estado.products.get(f.product);
      const elegible = p && !esDeInternet(p) && (p.nutrition_reference || conTabla[f.product]);
      const mal = error?.id === f.product;
      // Una fila (18-12-2026, opción A): «Almendras · 35 %» y la ✕; abajo los gramos (la «g» dentro del cuadro) y, en la
      // misma línea si cabe, la tabla del proveedor o de internet (con letra grande baja a la línea siguiente)
      return html`<li class="rec-fila" key=${f.product}>
        <span class="n"><label for=${`g-${f.product}`}>${nombre(f.product)}</label><span class="rec-pct"> · <output>${num(Math.round(pct[i] * 10) / 10)} %</output></span></span>
        <button type="button" class="cerrar" aria-label=${T.receta.quitar(nombre(f.product))} onClick=${() => { setFilas(filas.filter((x) => x !== f)); setError(null); }}><${Ico} n="cerrar" /></button>
        <span class="rec-abajo"><label class=${`rec-g${mal ? ' mal' : ''}`}><input id=${`g-${f.product}`} inputmode="decimal" autocomplete="off" value=${f.g} aria-label=${T.receta.gramos(nombre(f.product))}
          aria-invalid=${mal ? 'true' : undefined} onInput=${(e) => cambiar(f.product, { g: e.target.value })} /><span aria-hidden="true">g</span></label>
        ${elegible ? html`<select class="rec-tabla" aria-label=${T.receta.tabla(nombre(f.product))} value=${f.table === 'reference' ? 'reference' : 'record'} onChange=${(e) => cambiar(f.product, { table: e.target.value })}>
          <option value="record">${T.receta.delProveedor}</option><option value="reference">${T.receta.deInternet}</option></select>`
        : esDeInternet(p) && html`<span class="rec-nota chico">${T.receta.tablaInternet}</span>`}</span>
      </li>`;
    })}</ul>`}
    <div class="campo"><label for="rec-agregar">${T.receta.agregar}</label>
      <select id="rec-agregar" value="" aria-describedby="rec-ayuda" onChange=${(e) => { if (e.target.value) { setFilas([...filas, { product: e.target.value, g: '' }]); setError(null); e.target.value = ''; } }}>
        <option value="">${T.receta.elige}</option>${opciones.map((p) => html`<option key=${p.id} value=${p.id}>${p.product_name}</option>`)}</select>
      <span id="rec-ayuda" class="ayuda">${T.receta.noAparece}</span></div>
    ${error && html`<p class="campo"><span class="error" role="alert">${error.texto}</span></p>`}
    ${botones(hacer)}`;
}

/** Guarda la receta en la ficha (con «Deshacer»). */
async function guardarReceta(id, receta) {
  const antes = structuredClone(estado.products.get(id));
  await guardarProducto(withRecipe(antes, receta));
  avisar(T.receta.guardada(antes.product_name), () => guardarProducto(antes));
}

/** Desde Productos: la receta de la ficha. */
export function Guardada({ id }) {
  useAlmacen();
  const p = estado.products.get(id);
  if (p?.type !== 'mix') return html`<${NoEsta} />`;
  const guardar = async (r) => { await guardarReceta(id, r); ir(`/productos/${id}`); };
  return html`<${Pantalla} sec="productos" titulo=${T.receta.titulo(p.product_name)}
    cab=${html`<${Cab} volver=${`/productos/${id}`} etiquetaVolver="Volver al producto" donde=${p.product_name} />`}>
    <${Editor} receta=${p.recipe} botones=${(hacer) => html`<${Btn} onClick=${() => hacer(guardar)}>${T.receta.guardar}<//>`} />
  <//>`;
}

/** Al imprimir: usar una receta solo esta vez o guardarla en el producto. */
export function UnaVez({ id, desde }) {
  useAlmacen();
  const p = estado.products.get(id);
  if (p?.type !== 'mix') return html`<${NoEsta} />`;
  const s = estado.seleccion[id] ?? { ...porDefecto(id), n: 0 };
  const volver = () => ir(desde === 'revisar' ? '/imprimir/revisar' : '/imprimir', { comoEstaba: true });
  const poner = async (receta) => {
    const { receta: _, ...resto } = s;
    await guardarSeleccion({ ...estado.seleccion, [id]: { ...resto, n: Math.max(1, s.n), ...(receta ? { receta, variante: {} } : {}) } });
    volver();
  };
  return html`<${Pantalla} sec="imprimir" titulo=${T.receta.titulo(p.product_name)}
    cab=${html`<${Cab} volver=${volver} donde=${desde === 'revisar' ? T.revisar.titulo : T.imprimir.titulo} />`}>
    <${Editor} receta=${s.receta ?? p.recipe} botones=${(hacer) => html`
      <${Btn} onClick=${() => hacer(poner)}>${T.receta.soloEstaVez}<//>
      <${Btn} tipo="secundario" onClick=${() => hacer(async (r) => { await guardarReceta(id, r); await poner(null); })}>${T.receta.guardarProducto}<//>`} />
  <//>`;
}
