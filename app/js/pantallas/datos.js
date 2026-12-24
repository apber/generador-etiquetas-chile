// «Datos del producto» (ronda 2: «Ver los datos leídos», agrupado por estado), los editores de un dato y las fotos.
import { html, useEffect, useState } from '../../vendor/preact-htm.js';
import { T } from '../../textos.js';
import { Cab, Btn, Fila, Nota, Info, Ico, Opcion, ir, avisar, fecha } from '../ui.js';
import { Pantalla } from '../marco.js';
import { estado, useAlmacen, guardarProducto, leerArchivo } from '../datos/almacen.js';
import { avisos, noDice, avisoDeCampo, esDeTexto } from '../productos-info.js';
import { textoAviso } from '../avisos.js';
import { codigoBase } from '../buscar.js';
import { vieneDeImprimir, IrAImprimir } from '../vuelta.js';
import { NUTRIENTS } from '../../../src/nutrients.js';
import { NUTRIENT_LABELS } from '../../../src/i18n/es.js';
import { splitTopLevel } from '../../../src/ingredients.js';
import { addedFromIngredients, allergensInIngredients, containsIds } from '../../../src/reading/text.js';
import { NoEsta } from './productos.js';
import { Fotos as FotosNuevas } from './nuevo.js';

/** Nombre de un dato en minúsculas, para los avisos («el sodio», «la porción»). */
export function nombreCampo(k) {
  const n = NUTRIENTS.find((x) => x.key === k);
  if (n) return `«${NUTRIENT_LABELS[k].replace(/ \(.*\)$/, '')}»`;
  return `«${{ serving: T.datos.porcion, ingredients: T.datos.ingredientes, contains: T.datos.contiene, may_contain: T.datos.puede,
    country_of_origin: T.datos.origen, storage: T.datos.conservacion }[k] ?? k}»`;
}
/** Nombre de una línea de la etiqueta («Origen», «Puede contener», «Contiene»). */
export const nombreLinea = (campo) => ({ country_of_origin: T.datos.origen, may_contain: T.datos.puede, contains: T.datos.contiene,
  usage_instructions: T.datos.preparacion }[campo] ?? campo);
const num = (v) => (v == null ? '—' : String(v).replace('.', ','));
export const nombreAlergenos = (ids) => (ids ?? []).map((id) => estado.catalog.allergens.find((a) => a.id === id)?.name.es ?? id).join(', ');
const sinLlaves = (s) => (s ?? '').replace(/[{}]/g, '');

/** Cada dato de la ficha: clave, nombre, valor en texto. */
function datosDe(p) {
  const out = [];
  const c = p.composition ?? {};
  const s = p.nutrition?.serving;
  // Una infusión o especia sin tabla (18-12-2026) no muestra las filas vacías de la tabla
  const sinTabla = p.nutrition_exempt && !Object.keys(p.nutrition?.per_100g ?? {}).length;
  if (p.type === 'simple') {
    if (!sinTabla) out.push({ k: 'serving', n: T.datos.porcion, v: s ? `${s.household_measure ? `${s.household_measure} ` : ''}(${num(s.g)} g)` : T.datos.nada });
    for (const n of sinTabla ? [] : NUTRIENTS) {
      const v = p.nutrition?.per_100g?.[n.key];
      if (!v && n.group !== 'mandatory') continue;
      out.push({ k: n.key, n: NUTRIENT_LABELS[n.key], v: v ? num(v.value) : T.datos.nada });
    }
    out.push({ k: 'ingredients', n: T.datos.ingredientes, v: c.ingredients ? sinLlaves(c.ingredients) : T.datos.nada, largo: true });
    out.push({ k: 'contains', n: T.datos.contiene, v: c.contains == null ? T.datos.nada : nombreAlergenos(c.contains) || 'Nada', largo: true });
    out.push({ k: 'may_contain', n: T.datos.puede, v: c.may_contain == null ? T.datos.nada : nombreAlergenos(c.may_contain) || 'Nada', largo: true });
    out.push({ k: 'country_of_origin', n: T.datos.origen, v: c.country_of_origin ?? T.datos.nada });
    out.push({ k: 'storage', n: T.datos.conservacion, v: c.storage ?? estado.company?.default_storage ?? T.datos.nada, largo: true });
    // Infusiones y especias (18-12-2026): si lleva tabla y, en una infusión, cómo se prepara
    out.push({ k: 'nutrition_exempt', n: T.datos.tablaNut, v: T.datos.exenta[p.nutrition_exempt ?? 'no'] });
    if (p.nutrition_exempt === 'stimulant' || c.usage_instructions) out.push({ k: 'usage_instructions', n: T.datos.preparacion, v: c.usage_instructions ?? T.datos.nada, largo: true });
  }
  out.push({ k: 'description', n: T.datos.descripcion, v: (p.description ?? []).join(' / '), largo: true, fijo: true });
  if (p.highlight?.length) out.push({ k: 'highlight', n: T.datos.destacado, v: p.highlight.join(' / '), largo: true, fijo: true });
  return out;
}

/** Valor de una línea leída sin confirmar, en texto. */
export const valorLinea = (p, campo) => (['country_of_origin', 'usage_instructions'].includes(campo) ? p.composition[campo] : nombreAlergenos(p.composition[campo]) || 'Nada');

/** «El proveedor no lo dice»: queda anotado y deja de pedirse; la etiqueta sigue sin esa línea y se puede cambiar. */
export async function proveedorNoDice(id, campo) {
  const p = estado.products.get(id);
  const alert = avisoDeCampo(campo);
  const antes = p.confirmed_alerts;
  const ca = [...(antes ?? []).filter((x) => x.alert !== alert), { alert, decision: 'accepted', date: new Date().toISOString().slice(0, 10), note: 'El proveedor no lo informa (app)' }];
  await guardarProducto({ ...p, confirmed_alerts: ca });
  avisar(T.datos.anotado, () => guardarProducto({ ...estado.products.get(id), confirmed_alerts: antes }));
}
export async function confirmarCampo(id, campo, texto) {
  const p = estado.products.get(id);
  const antes = p.field_states;
  await guardarProducto({ ...p, field_states: { ...antes, [campo]: 'confirmed' } });
  avisar(T.datos.confirmado(texto), () => guardarProducto({ ...estado.products.get(id), field_states: antes }));
}

/** Quita un texto del destacado (los demás siguen). */
async function quitarDestacado(id, texto) {
  const { highlight, ...sin } = estado.products.get(id);
  const queda = highlight.filter((x) => x !== texto);
  await guardarProducto(queda.length ? { ...sin, highlight: queda } : sin);
  avisar(T.avisos.textoQuitado(texto), () => guardarProducto({ ...estado.products.get(id), highlight }));
}
/**
 * Un texto que la norma no permite y cómo se arregla (24-12-2026): { texto, accion, hacer }. El destacado se quita ahí
 * mismo; la preparación y el nombre se cambian en su pantalla. producto: su nombre, para el aviso de Revisar.
 */
export function arregloTexto(id, a, producto) {
  const { texto } = textoAviso(a, producto);
  const donde = a.fields[0];
  if (donde === 'highlight') return { texto, accion: T.avisos.quitarTexto, hacer: () => quitarDestacado(id, a.params.text) };
  if (donde === 'usage_instructions') return { texto, accion: T.lista.cambiar, hacer: () => ir(`/productos/${id}/editar/${donde}`) };
  return { texto, accion: T.ficha.cambiarNombre, hacer: () => ir(`/productos/${id}/nombre`) };
}
export function AvisoTexto({ id, aviso, producto }) {
  const t = arregloTexto(id, aviso, producto);
  return html`<${Nota} accion=${t.accion} onAccion=${t.hacer}>${t.texto}<//>`;
}

/** Campo editable de un aviso (para «Arreglar»). */
const EDITABLE = new Set(['serving', 'ingredients', 'contains', 'may_contain', 'country_of_origin', 'storage', 'usage_instructions',
  'nutrition_exempt', ...NUTRIENTS.map((n) => n.key)]);
const campoDeAviso = (a) => {
  const base = codigoBase(a.code);
  if (base === 'missing_nutrient') return a.params?.key;
  return { missing_may_contain: 'may_contain', missing_contains: 'contains', missing_origin: 'country_of_origin', missing_ingredients: 'ingredients',
    missing_serving: 'serving', missing_preparation: 'usage_instructions', exempt_other_ingredients: 'ingredients' }[base] ?? null;
};

/** Con más de estos datos sin escribir, van en una lista con un solo aviso (y no un aviso por cada uno). */
const MAX_AVISOS_SUELTOS = 2;

export function Datos({ id }) {
  useAlmacen();
  const p = estado.products.get(id);
  if (!p) return html`<${NoEsta} />`;
  const st = p.field_states ?? {};
  const lista = datosDe(p);
  const dudosos = lista.filter((d) => st[d.k] === 'doubtful');
  const porConf = lista.filter((d) => st[d.k] === 'unconfirmed');
  const simple = p.type === 'simple';
  const sinDatos = p.status === 'pending';
  // Lo que falta (23-12-2026): todo en una ficha sin datos; si no, lo que piden los avisos
  const todos = avisos(id);
  const falta = (a) => codigoBase(a.code).startsWith('missing_') && EDITABLE.has(campoDeAviso(a));
  const faltan = !simple ? [] : sinDatos ? lista.filter((d) => d.v === T.datos.nada && EDITABLE.has(d.k)).map((d) => d.k) : [...new Set(todos.filter(falta).map(campoDeAviso))];
  const juntos = faltan.length > MAX_AVISOS_SUELTOS;
  const av = todos.filter((a) => a.code !== 'pending' && !esDeTexto(a) && !(juntos && falta(a)));
  const conf = lista.filter((d) => !d.fijo && st[d.k] !== 'doubtful' && st[d.k] !== 'unconfirmed' && !(juntos && faltan.includes(d.k)));
  const confirmar = (k, n) => confirmarCampo(id, k, n);
  const Dato = ({ d }) => html`<div class=${`dato${d.largo ? ' largo' : ''}`}><span>${d.n}</span><span class="v">${d.v}</span></div>`;
  return html`<${Pantalla} sec="productos" titulo=${T.datos.titulo}
    cab=${html`<${Cab} volver=${`/productos/${id}`} etiquetaVolver="Volver al producto" donde=${p.product_name} />`} fijo=${vieneDeImprimir() && html`<${IrAImprimir} />`}>
    ${todos.filter(esDeTexto).map((a) => html`<${AvisoTexto} key=${a.code} id=${id} aviso=${a} />`)}
    ${juntos && html`<div class="nota"><${Ico} n="alerta" /><span class="tx">${T.datos.faltanVarios(faltan.length)}</span>
        <div class="fila-botones" style="flex-basis:100%"><${Btn} tipo="secundario" chico ico="camara" onClick=${() => ir(`/productos/${id}/fotos/nuevas`)}>${T.ficha.sacarFotos}<//>
          ${faltan.includes('energy_kcal') && html`<${Btn} tipo="secundario" chico onClick=${() => ir(`/productos/${id}/internet`)}>${T.lista.rellenar}<//>`}</div></div>
      <section class="grupo"><h2>${T.datos.escribirT}</h2><div class="tarjeta lista">${faltan.map((k, i) => html`<${Fila} key=${k} primera=${i === 0} n=${nombreEditor(k)}
        onClick=${() => ir(`/productos/${id}/editar/${k}`)} />`)}</div></section>`}
    ${sinDatos && !simple && html`<${Nota} accion=${T.lista.armarReceta} onAccion=${() => ir(`/productos/${id}/receta`)}>${T.lista.sinDatosMezcla}<//>`}
    ${av.map((a) => {
      const t = textoAviso(a);
      const campo = campoDeAviso(a);
      const comp = a.params?.component;   // aviso de un ingrediente de la mezcla: se completa en su ficha
      if (!simple && estado.products.has(comp)) return html`<${Nota} key=${a.code} accion=${t.accion} onAccion=${() => ir(`/productos/${comp}/datos`)}>${t.texto}<//>`;
      return html`<div class="nota" key=${a.code}><${Ico} n="alerta" /><span class="tx">${t.texto}</span>
        <div class="fila-botones" style="flex-basis:100%">
          ${campo && EDITABLE.has(campo) && html`<${Btn} tipo="secundario" chico onClick=${() => ir(`/productos/${id}/editar/${campo}`)}>${T.nuevo.escribir}<//>`}
          ${(a.code === 'missing_may_contain' || a.code === 'missing_origin') && html`<${Btn} tipo="secundario" chico ico="nodice" onClick=${() => proveedorNoDice(id, campo)}>${T.revisar.noDice}<//>`}
          ${codigoBase(a.code) === 'missing_nutrient' && simple && html`<${Btn} tipo="secundario" chico onClick=${() => ir(`/productos/${id}/internet`)}>${T.lista.rellenar}<//>`}
          <${Btn} tipo="secundario" chico onClick=${() => ir(`/productos/${id}/fotos`)}>${T.nuevo.sacarCerca}<//></div></div>`;
    })}
    ${noDice(id).map((c) => html`<${Nota} key=${`nd-${c}`} accion=${T.lista.cambiar} onAccion=${() => ir(`/productos/${id}/editar/${c}`)}>${T.lista.noDice(nombreLinea(c))}<//>`)}
    ${dudosos.length > 0 && html`<section class="grupo"><h2><span class="et du"><${Ico} n="excl" />${T.datos.dudoso}</span></h2>
      ${dudosos.map((d) => html`<div class="nota" key=${d.k}><div class="tx" style="flex-basis:100%"><${Dato} d=${d} /></div>
        <${Btn} tipo="secundario" chico onClick=${() => ir(`/productos/${id}/editar/${d.k}`)}>${T.datos.arreglar(d.n.replace(/ \(.*\)$/, '').toLowerCase())}<//></div>`)}</section>`}
    ${porConf.length > 0 && html`<section class="grupo"><h2><span class="et pc"><${Ico} n="preg" />${T.datos.porConfirmar}</span></h2>
      ${porConf.map((d) => html`<div class="tarjeta" key=${d.k}><${Dato} d=${d} />
        <div class="fila-botones"><${Btn} chico onClick=${() => confirmar(d.k, d.v)}>${T.datos.confirmar(d.v.length > 24 ? `${d.v.slice(0, 22)}…` : d.v)}<//>
        ${EDITABLE.has(d.k) && html`<${Btn} tipo="secundario" chico onClick=${() => ir(`/productos/${id}/editar/${d.k}`)}>Cambiar<//>`}</div></div>`)}</section>`}
    ${conf.length > 0 && html`<details class="tarjeta" open=${!dudosos.length && !porConf.length && !juntos}><summary><span>${T.datos.confirmados(conf.length)}</span><${Ico} n="sig" /></summary>
      <div class="dentro">${conf.map((d) => html`<${Dato} key=${d.k} d=${d} />`)}</div></details>`}
    ${p.sources?.length > 0 && html`<p class="chico">${T.datos.fuente}: ${[...new Set(p.sources.map((s) => s.from))].join(' · ')}</p>`}
  <//>`;
}

// ---- Editar un dato ----
const esNutriente = (k) => NUTRIENTS.some((n) => n.key === k);
export const nombreEditor = (campo) => (esNutriente(campo) ? NUTRIENT_LABELS[campo] : { serving: T.datos.porcion, ingredients: T.datos.ingredientes, contains: T.datos.contiene,
  may_contain: T.datos.puede, country_of_origin: T.datos.origen, storage: T.datos.conservacion, usage_instructions: T.datos.preparacion,
  nutrition_exempt: T.datos.tablaNut }[campo]);

export function Editar({ id, campo }) {
  const p = estado.products.get(id);
  if (!p) return html`<${NoEsta} />`;
  const volver = () => ir(`/productos/${id}/datos`);
  return html`<${Pantalla} sec="productos" titulo=${nombreEditor(campo)}
    cab=${html`<${Cab} volver=${volver} etiquetaVolver="Volver a Datos del producto" donde=${p.product_name} />`}>
    <${EditorCampo} id=${id} campo=${campo} alGuardar=${volver} />
    ${['may_contain', 'country_of_origin'].includes(campo) && p.type === 'simple' && p.composition?.[campo] == null && !noDice(id).includes(campo)
      && html`<${Btn} tipo="secundario" ico="nodice" onClick=${async () => { await proveedorNoDice(id, campo); volver(); }}>${T.revisar.noDice}<//>`}
  <//>`;
}

/** Los campos para escribir un dato y su botón (en «Editar» y, al imprimir, en la misma pantalla de Revisar). */
export function EditorCampo({ id, campo, alGuardar }) {
  const p = estado.products.get(id);
  const c = p?.composition ?? {};
  const inicial = () => {
    if (!p) return '';
    if (esNutriente(campo)) return num(p.nutrition?.per_100g?.[campo]?.value ?? '').replace('—', '');
    if (campo === 'serving') return { g: p.nutrition?.serving?.g ?? '', m: p.nutrition?.serving?.household_measure ?? '' };
    if (campo === 'contains' || campo === 'may_contain') return new Set(c[campo] ?? []);
    if (campo === 'ingredients') return sinLlaves(c.ingredients);
    if (campo === 'nutrition_exempt') return p.nutrition_exempt ?? 'no';
    return c[campo] ?? '';
  };
  const [v, setV] = useState(inicial);
  const [err, setErr] = useState(null);
  if (!p) return null;
  const nombreCampo = nombreEditor(campo);
  const fuenteApp = () => {
    const sources = [...(p.sources ?? [])];
    if (!sources.some((s) => s.id === 'app')) sources.push({ id: 'app', level: 1, kind: 'manual', from: 'Escrito en la app', date: new Date().toISOString().slice(0, 10), files: [] });
    return sources;
  };
  const guardar = async () => {
    const q = structuredClone(p);
    if (campo === 'nutrition_exempt') {   // no es un dato leído: solo dice si el producto lleva tabla
      if (v === 'no') delete q.nutrition_exempt; else q.nutrition_exempt = v;
      await guardarProducto(q);
      avisar(T.datos.exentaGuardada(v), () => guardarProducto(p));
      alGuardar?.();
      return;
    }
    q.field_states = { ...(q.field_states ?? {}), [campo]: 'confirmed' };
    if (q.status === 'pending') q.status = 'active';   // con su primer dato escrito deja de estar «Sin datos»
    if (esNutriente(campo)) {
      const x = Number(String(v).replace(',', '.'));
      if (!String(v).trim() || !Number.isFinite(x) || x < 0) { setErr('Escribe un número, por ejemplo 12,5.'); return; }
      q.nutrition.per_100g = { ...(q.nutrition.per_100g ?? {}), [campo]: { value: x, source: 'app' } };
    } else if (campo === 'serving') {
      const g = Number(String(v.g).replace(',', '.'));
      if (!Number.isFinite(g) || g <= 0) { setErr('Escribe los gramos de la porción, por ejemplo 30.'); return; }
      q.nutrition.serving = { g, household_measure: v.m.trim() || null, source: 'app' };
    } else if (campo === 'contains' || campo === 'may_contain') {
      q.composition[campo] = [...v];
    } else if (campo === 'ingredients') {
      if (!v.trim()) { setErr('Escribe los ingredientes.'); return; }
      ingredientesEscritos(q, v.trim());
    } else {
      if (campo === 'country_of_origin' && !String(v).trim()) { setErr('Escribe el país, por ejemplo Chile.'); return; }
      if (campo === 'usage_instructions' && !String(v).trim()) { setErr(T.datos.preparacionFalta); return; }
      q.composition[campo] = String(v).trim() || null;
    }
    q.sources = fuenteApp();
    q.composition.field_sources = { ...(q.composition.field_sources ?? {}), ...(['ingredients', 'contains', 'may_contain', 'country_of_origin', 'storage', 'usage_instructions'].includes(campo) ? { [campo]: 'app' } : {}) };
    if (!Object.keys(q.composition.field_sources).length) delete q.composition.field_sources;
    // Con el dato escrito, «El proveedor no lo dice» deja de valer
    const aviso = avisoDeCampo(campo);
    if (aviso && q.composition[campo] != null && q.confirmed_alerts) q.confirmed_alerts = q.confirmed_alerts.filter((a) => a.alert !== aviso);
    await guardarProducto(q);
    avisar(`Se guardó ${nombreCampo.replace(/ \(.*\)$/, '').toLowerCase()}.`, () => guardarProducto(p));
    alGuardar?.();
  };
  return html`
    ${esNutriente(campo) && html`<div class="campo"><label for="v">${nombreCampo} en 100 g</label>
      <input id="v" inputmode="decimal" autocomplete="off" value=${v} onInput=${(e) => { setV(e.target.value); setErr(null); }} /></div>`}
    ${campo === 'serving' && html`<div class="campo"><label for="g">Gramos de la porción</label>
      <input id="g" inputmode="decimal" value=${v.g} onInput=${(e) => { setV({ ...v, g: e.target.value }); setErr(null); }} /></div>
      <div class="campo"><label for="m">Medida casera</label><input id="m" value=${v.m} aria-describedby="m-ayuda" onInput=${(e) => setV({ ...v, m: e.target.value })} />
      <span id="m-ayuda" class="ayuda">Por ejemplo: ¼ taza, 2 cucharadas, 5 unidades.</span></div>`}
    ${(campo === 'contains' || campo === 'may_contain') && html`<p class="chico">Marca los que dice la bolsa del proveedor.</p>
      <div class="tarjeta lista">${estado.catalog.allergens.filter((a) => a.group !== 'gluten_cereals' || campo === 'may_contain').map((a) => html`<label class="opcion" key=${a.id}>
        <input type="checkbox" style="width:28px;height:28px;margin:0 10px" checked=${v.has(a.id)} onChange=${(e) => { const s = new Set(v); if (e.target.checked) s.add(a.id); else s.delete(a.id); setV(s); }} />
        <span class="tx"><span class="n">${a.name.es}</span></span></label>`)}</div>`}
    ${['ingredients', 'storage', 'country_of_origin', 'usage_instructions'].includes(campo) && html`<div class="campo"><label for="t">${nombreCampo}</label>
      <textarea id="t" rows=${campo === 'country_of_origin' ? 1 : campo === 'usage_instructions' ? 3 : 5} placeholder=${EJEMPLO[campo] ?? undefined}
        aria-describedby=${AYUDA[campo] ? 't-ayuda' : undefined} onInput=${(e) => { setV(e.target.value); setErr(null); }}>${v}</textarea>
      ${AYUDA[campo] && html`<span id="t-ayuda" class="ayuda">${AYUDA[campo]}</span>`}</div>`}
    ${campo === 'nutrition_exempt' && html`<p class="chico">${T.datos.exentaD}</p>
      <div class="tarjeta lista" role="radiogroup" aria-label=${nombreCampo}>${['no', 'stimulant', 'spice'].map((k) => html`<${Opcion} key=${k}
        nombre="exenta" valor=${k} elegido=${v === k} n=${T.datos.exentaOp[k][0]} d=${T.datos.exentaOp[k][1]} onElegir=${setV} />`)}</div>
      ${v !== 'no' && html`<${Info}>${T.datos.exentaNota}<//>`}`}
    ${err && html`<p class="campo"><span class="error" role="alert">${err}</span></p>`}
    <${Btn} onClick=${guardar}>${T.comun.guardar}<//>`;
}

// Ejemplo dentro de la casilla y ayuda bajo ella (Origen: «Ej.: Argentina», 18-12-2026)
const EJEMPLO = { country_of_origin: T.datos.origenEj, usage_instructions: T.datos.preparacionEj, ingredients: undefined };
const AYUDA = { ingredients: 'Como en la bolsa. Los alérgenos de «Contiene» salen en negrita solos.', usage_instructions: T.datos.preparacionAyuda };

/**
 * Ingredientes escritos a mano (23-12-2026): además del texto, lo que se agregó (azúcar, grasa o sal: decide qué sellos
 * se evalúan; antes quedaba el de los ingredientes anteriores) y, si «Contiene» estaba vacío, los alérgenos que
 * nombran los ingredientes, «Por confirmar» (no salen en la etiqueta hasta que la persona los confirme).
 */
function ingredientesEscritos(q, texto) {
  const c = q.composition;
  const uno = splitTopLevel(texto).length === 1 && !texto.includes('(');   // la sal sola es el producto, no sal agregada
  c.added = uno ? [] : addedFromIngredients(texto);
  if (c.contains == null) {
    const ids = containsIds(allergensInIngredients(texto, estado.catalog).map((h) => h.id));
    if (ids.length) { c.contains = ids; q.field_states.contains = 'unconfirmed'; }
  }
  c.ingredients = marcarAlergenos(texto, c.contains ?? []);
}

/** Pone {…} en los alérgenos de «Contiene» que aparecen en el texto (para la negrita). */
export function marcarAlergenos(texto, ids) {
  let t = texto.replace(/[{}]/g, '');
  const nombres = ids.flatMap((id) => {
    const a = estado.catalog.allergens.find((x) => x.id === id);
    return [a?.name.es, ...(estado.catalog.reading_aliases?.[id] ?? [])].filter(Boolean);
  }).sort((a, b) => b.length - a.length);
  for (const n of nombres) {
    const re = new RegExp(`(^|[^\\p{L}{])(${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}}])`, 'giu');
    t = t.replace(re, '$1{$2}');
  }
  return t;
}

// ---- Fotos del proveedor ----
export function Fotos({ id }) {
  useAlmacen();
  const p = estado.products.get(id);
  const [lista, setLista] = useState(null);
  const [nuevas, setNuevas] = useState(false);
  useEffect(() => {
    let urls = [];
    (async () => {
      const ind = (await leerArchivo(`fotos/${id}/indice.json`)) ?? [];
      const out = [];
      for (const f of ind) {
        const b = await leerArchivo(`fotos/${id}/${f.archivo}`);
        const url = b instanceof Blob ? URL.createObjectURL(b) : null;
        if (url) urls.push(url);
        out.push({ ...f, url });
      }
      setLista(out);
    })();
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [id, estado.version]);
  if (!p) return html`<${NoEsta} />`;
  if (nuevas) return html`<${FotosNuevas} productoId=${id} />`;
  return html`<${Pantalla} sec="productos" titulo=${T.ficha.fotos}
    cab=${html`<${Cab} volver=${`/productos/${id}`} etiquetaVolver="Volver al producto" donde=${p.product_name} />`}>
    ${lista && !lista.length && html`<p>${T.ficha.fotosD(0)}</p>`}
    <div class="hojas">${(lista ?? []).map((f) => html`<figure class="hoja" key=${f.archivo}>
      ${f.url ? html`<a href=${f.url} target="_blank" rel="noopener"><img class="mini" style="width:100%;height:auto" src=${f.url} alt=${`Foto del ${fecha(f.fecha)}`} /></a>` : html`<span class="chico">Se baja de OneDrive…</span>`}
      <figcaption class="chico">${fecha(f.fecha)}</figcaption></figure>`)}</div>
    <${Info}>Si la bolsa cambió o algo no se leyó bien, saca fotos nuevas: se vuelven a leer y los datos se actualizan.<//>
    <${Btn} ico="camara" onClick=${() => setNuevas(true)}>Sacar fotos nuevas<//>
  <//>`;
}
