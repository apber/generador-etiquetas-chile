// Buscar un alimento que no está en la biblioteca (16-12-2026): USDA FoodData Central da la tabla y Open Food Facts
// solo se usa para comparar (su licencia, ODbL, pide compartir igual si se combinan los datos). Se acepta si al menos
// otra tabla independiente del mismo alimento, en la misma forma, no difiere más de 15 %; una tabla idéntica a la de
// USDA es una copia y no cuenta. Sin consenso no se llena nada. Corre en el servidor (la clave de USDA es secreta).

import { roundHalfUp } from '../rounding.js';
import { checkValues } from '../nutrients.js';
import { normalName } from './library.js';

// Alimentos que se saben decir en inglés: español (singular y plural) → [inglés, alérgenos, ingrediente]
const FOOD = {
  almendra: ['almonds', ['almond']], nuez: ['walnuts', ['walnut']], nueces: ['walnuts', ['walnut']], avellana: ['hazelnuts', ['hazelnut']],
  pecan: ['pecans', ['pecan']], pecana: ['pecans', ['pecan']], macadamia: ['macadamia', ['macadamia']], caju: ['cashew', ['cashew']],
  pistacho: ['pistachio', ['pistachio']], mani: ['peanuts', ['peanut']], pasa: ['raisins', []], ciruela: ['plums', []], damasco: ['apricots', []],
  datil: ['dates', []], higo: ['figs', []], durazno: ['peaches', []], manzana: ['apples', []], pera: ['pears', []], coco: ['coconut', []],
  chia: ['chia', []], sesamo: ['sesame', ['sesame']], ajonjoli: ['sesame', ['sesame']], maravilla: ['sunflower', []], girasol: ['sunflower', []],
  zapallo: ['pumpkin', []], calabaza: ['pumpkin', []], linaza: ['flaxseed', []], lino: ['flaxseed', []], canamo: ['hemp', []], amapola: ['poppy', []],
  quinoa: ['quinoa', []], quinua: ['quinoa', []], amaranto: ['amaranth', []], mijo: ['millet', []], trigo: ['wheat', ['gluten']], cebada: ['barley', ['gluten']],
  centeno: ['rye', ['gluten']], avena: ['oats', ['gluten']], arroz: ['rice', []], maiz: ['corn', []], lenteja: ['lentils', []], garbanzo: ['chickpeas', []],
  poroto: ['beans', []], arveja: ['peas', []], soya: ['soybeans', ['soy']], cacao: ['cocoa', []], canela: ['cinnamon', []], oregano: ['oregano', []],
  comino: ['cumin', []], pimienta: ['pepper', []], curcuma: ['turmeric', []], jengibre: ['ginger', []], laurel: ['bay leaf', []], albahaca: ['basil', []],
  tomillo: ['thyme', []], romero: ['rosemary', []], clavo: ['cloves', []], paprika: ['paprika', []], goji: ['goji', []], zarzaparrilla: ['currants', []],
};
const SHAPE = { tostado: 'roasted', tostada: 'roasted', crudo: 'raw', cruda: 'raw', seco: 'dried', seca: 'dried', deshidratado: 'dried', deshidratada: 'dried',
  molido: 'ground', molida: 'ground', polvo: 'ground', entero: 'whole', entera: 'whole', rallado: 'dried', rallada: 'dried' };
// Frutas, hierbas y especias: se buscan secas aunque el nombre no lo diga (son las que vende la empresa); la fresca no sirve
const DRY = new Set(['pasa', 'ciruela', 'damasco', 'datil', 'higo', 'durazno', 'manzana', 'pera', 'coco', 'goji', 'zarzaparrilla', 'canela', 'oregano', 'comino',
  'pimienta', 'curcuma', 'jengibre', 'laurel', 'albahaca', 'tomillo', 'romero', 'clavo', 'paprika']);
const IGNORE = new Set(['de', 'del', 'la', 'el', 'en', 'semilla', 'pepa', 'grano', 'sin', 'carozo', 'cascara', 'pelada', 'pelado', 'castana', 'hoja', 'baya']);
// Otra forma del alimento: si USDA la nombra y la persona no, no es el mismo producto
const OTHER = /\b(oil|butter|flour|meal|paste|milk|cream|beverages?|juice|syrup|canned|cooked|boiled|stewed|sweetened|glazed|candied|honey|chocolate|snacks?|cookies?|bread|cereals?|candies|babyfood|soup|sauce|frozen|leaves|flowers|formulated|mixed|fortified|enriched|prepared|sprouted|infant|imitation|bran|protein|decorticated|defatted|blanched)\b/i;

const singular = (w) => w.replace(/(?<=[aeo])s$/, '').replace(/^(.+[lnrdz])es$/, '$1');

/** Nombre en español → { terms: [inglés], salt: true | false | null, contains, words } o null si hay una palabra desconocida. */
export function translate(name) {
  const t = normalName(name);
  const salt = /\bcon sal\b|\bsalad[oa]s?\b/.test(t) ? true : /\bsin sal\b/.test(t) ? false : null;
  const words = t.replace(/\b(con|sin) sal\b|\bsalad[oa]s?\b/g, ' ').split(' ').filter(Boolean);
  const terms = [], contains = [], known = [];
  let foods = 0;
  for (const w of words) {
    const s = FOOD[w] || SHAPE[w] || IGNORE.has(w) ? w : singular(w);
    if (FOOD[s]) { terms.push(FOOD[s][0]); contains.push(...FOOD[s][1]); known.push(s); foods++; } else if (SHAPE[s]) terms.push(SHAPE[s]); else if (!IGNORE.has(s)) return null;
  }
  return foods === 1 ? { terms, salt, contains, words: known, dry: DRY.has(known[0]) && !terms.includes('raw') } : null;   // dos alimentos = una mezcla: no se busca
}

const NUM = { 203: 'protein_g', 204: 'total_fat_g', 205: 'hc', 291: 'dietary_fiber_g', 269: 'total_sugars_g', 307: 'sodium_mg', 606: 'saturated_fat_g',
  645: 'monounsaturated_fat_g', 646: 'polyunsaturated_fat_g', 605: 'trans_fat_g', 601: 'cholesterol_mg' };

/** De un alimento de la respuesta de USDA (foods/search) a los valores de la ficha, o null si faltan filas obligatorias. */
export function usdaValues(food) {
  const v = {};
  for (const n of food.foodNutrients ?? []) {
    const k = NUM[String(n.nutrientNumber ?? '').replace(/\..*$/, '')];
    if (k && v[k] == null && Number.isFinite(n.value)) v[k] = n.value;
  }
  if ([v.protein_g, v.total_fat_g, v.hc, v.sodium_mg].some((x) => x == null)) return null;
  const disp = Math.max(0, v.hc - (v.dietary_fiber_g ?? 0));
  if (v.total_sugars_g == null) { if (disp > 10) return null; v.total_sugars_g = 0; }
  if (v.total_fat_g > 1 && [v.saturated_fat_g, v.monounsaturated_fat_g, v.polyunsaturated_fat_g].some((x) => x == null)) return null;
  const { hc, ...rest } = v;
  const out = { energy_kcal: Math.round(4 * v.protein_g + 4 * disp + 9 * v.total_fat_g), ...rest, trans_fat_g: v.trans_fat_g ?? 0,
    cholesterol_mg: v.cholesterol_mg ?? 0, available_carbohydrates_g: disp, total_sugars_g: Math.min(v.total_sugars_g, disp) };
  return Object.fromEntries(Object.entries(out).map(([k, x]) => [k, roundHalfUp(x, 1)]));
}

/** El alimento de USDA que corresponde: todas las palabras, la misma forma y la descripción más corta. */
export function pickUsda(foods, q) {
  const ok = (f) => {
    const d = f.description.toLowerCase();
    if (!q.terms.every((t) => d.includes(t === 'roasted' ? 'roast' : t))) return false;
    if (OTHER.test(d.replace(/not sweetened|unsweetened|without added sugar/g, ''))) return false;
    if (q.dry && !/dried|dehydrated|ground|spices|powder|raisins|dates/.test(d)) return false;
    if (/roast|toasted/.test(d) && !q.terms.includes('roasted')) return false;
    if (/oil roasted|oil-roasted/.test(d)) return false;
    const salted = /with salt|salt added|salted/.test(d) && !/without salt|unsalted/.test(d);
    return salted === (q.salt === true);
  };
  return [...foods].filter(ok).sort((a, b) => a.description.length - b.description.length)
    .map((f) => ({ food: f, values: usdaValues(f) })).find((x) => x.values && !checkValues(x.values).length) ?? null;
}

/** De un producto de Open Food Facts a { protein_g, total_fat_g, carbohydrates_g }, o null. */
export function offValues(p) {
  const n = p.nutriments ?? {};
  const [a, b, c] = ['proteins_100g', 'fat_100g', 'carbohydrates_100g'].map((k) => (n[k] === '' || n[k] == null ? NaN : Number(n[k])));
  if (![a, b, c].every(Number.isFinite)) return null;
  const kcal = Number(n['energy-kcal_100g']);
  const fiber = Number(n.fiber_100g) || 0;
  const calc = 4 * a + 4 * c + 9 * b;
  // Una tabla que no cuadra consigo misma no sirve para comparar (se acepta que cuente la fibra o no)
  if (Number.isFinite(kcal) && Math.min(Math.abs(calc - kcal), Math.abs(calc + 2 * fiber - kcal), Math.abs(calc - 4 * fiber - kcal)) > 0.15 * kcal) return null;
  return { protein_g: a, total_fat_g: b, carbohydrates_g: c };
}

export const MAX_DIFFERENCE = 0.15;
const close = (a, b) => Math.abs(a - b) <= Math.max(1.5, MAX_DIFFERENCE * Math.max(a, b));   // 1,5 g: en valores chicos, 15 % es menos que el redondeo

/** Compara la tabla de USDA con las de Open Food Facts: { agree, compared } (tablas distintas entre sí, sin copias). */
export function consensus(usda, products) {
  const seen = new Set();
  let agree = 0;
  for (const p of products) {
    const v = offValues(p);
    if (!v) continue;
    const key = Object.values(v).map((x) => x.toFixed(1)).join('|');
    if (seen.has(key)) continue;
    const total = usda.available_carbohydrates_g + (usda.dietary_fiber_g ?? 0);
    const same = (x, y) => Math.abs(x - y) < 0.06;
    if (same(v.protein_g, usda.protein_g) && same(v.total_fat_g, usda.total_fat_g)
      && (same(v.carbohydrates_g, usda.available_carbohydrates_g) || same(v.carbohydrates_g, total))) continue;   // copia de USDA
    seen.add(key);
    if (close(v.protein_g, usda.protein_g) && close(v.total_fat_g, usda.total_fat_g)
      && (close(v.carbohydrates_g, usda.available_carbohydrates_g) || close(v.carbohydrates_g, total))) agree++;
  }
  return { agree, compared: seen.size };
}

/** Solo productos de Open Food Facts de ese alimento y nada más (por su nombre y, si se sabe, un solo ingrediente). */
export function sameFood(p, q) {
  const n = normalName(`${p.product_name ?? ''} ${p.product_name_es ?? ''} ${p.product_name_en ?? ''}`);
  if (Number(p.ingredients_n) > (q.salt ? 3 : 2)) return false;
  if (/\b(chocolate|miel|honey|barra|bar|galleta|cookie|aceite|oil|bebida|drink|leche|milk|mix|crema|butter|harina|flour|caramel\w*|yogh?urt?)\b/.test(n)) return false;
  return q.words.every((w) => n.includes(w.slice(0, Math.max(4, w.length - 1)))) || n.includes(q.terms[0].slice(0, -1));
}

const USDA_URL = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const OFF_URL = 'https://world.openfoodfacts.org/cgi/search.pl';

/**
 * Busca un alimento por su nombre. Devuelve { status: 'found', food } | { status: 'not_found' | 'no_consensus' |
 * 'no_key' | 'unavailable', detail }. apiKey: la de USDA (api.data.gov); userAgent: lo pide Open Food Facts.
 */
export async function searchReference(name, { apiKey, fetchImpl = fetch, userAgent = 'generador-etiquetas-chile (https://github.com/apber/generador-etiquetas-chile)' }) {
  const q = translate(name);
  if (!q) return { status: 'not_found', detail: 'El nombre no es de un alimento conocido.' };
  if (!apiKey) return { status: 'no_key', detail: 'El servidor no tiene la clave de USDA (USDA_API_KEY).' };
  const query = [...q.terms, ...(q.salt === true ? ['with salt'] : [])].join(' ');
  const r = await fetchImpl(USDA_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Api-Key': apiKey },
    body: JSON.stringify({ query, dataType: ['SR Legacy', 'Foundation'], pageSize: 50 }) });
  if (!r.ok) return { status: 'unavailable', detail: `USDA respondió ${r.status}.` };
  const hit = pickUsda((await r.json()).foods ?? [], q);
  if (!hit) return { status: 'not_found', detail: `USDA no tiene «${query}».` };
  const url = `${OFF_URL}?${new URLSearchParams({ search_terms: normalName(name), search_simple: '1', action: 'process', json: '1', page_size: '50',
    fields: 'product_name,product_name_es,product_name_en,ingredients_n,nutriments' })}`;
  const o = await fetchImpl(url, { headers: { 'User-Agent': userAgent } });
  if (!o.ok) return { status: 'unavailable', detail: `Open Food Facts respondió ${o.status}.` };
  const c = consensus(hit.values, ((await o.json()).products ?? []).filter((p) => sameFood(p, q)));
  if (!c.agree) return { status: 'no_consensus', detail: `USDA «${hit.food.description}» no coincide con otra tabla (${c.compared} comparadas).` };
  const plain = normalName(name) && String(name).toLowerCase().replace(/\s*\b(con|sin) sal\b/g, '').trim();
  return { status: 'found', food: {
    name: String(name).toLowerCase(), contains: [...new Set(q.contains)], added: q.salt ? [{ nutrient: 'sodium', ingredient: 'sal' }] : [],
    ingredients: `${q.contains.length ? `{${plain}}` : plain}${q.salt ? ', sal' : ''}`,
    serving: { g: 30, household_measure: '¼ taza' }, per_100g: hit.values,
    source: { from: `USDA FoodData Central: «${hit.food.description}» (FDC ${hit.food.fdcId})`, link: `https://fdc.nal.usda.gov/food-details/${hit.food.fdcId}/nutrients`,
      note: `Datos de internet: valores típicos por 100 g, dominio público. Comparados con Open Food Facts: ${c.agree} de ${c.compared} tablas independientes no difieren más de 15 %. H. de C. disponibles = totales − fibra; energía = 4·proteínas + 4·H. de C. disponibles + 9·grasas.` },
  } };
}
