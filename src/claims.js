// Checks on the label texts (product name, description, highlight, extra text).
// Basis: RSA art. 120 and 120 bis, Manual de Etiquetado MINSAL 2017, Ley 19.496 (truthful claims).
// These checks flag likely problems for review; they do not replace a regulatory review.

const normalize = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** The words of the original text that match a pattern written for the normalized text. */
function matchIn(text, re) {
  let norm = '';
  const at = [];
  [...text].forEach((c, i) => { for (const n of normalize(c)) { norm += n; at.push(i); } });
  const m = re.exec(norm);
  if (!m) return null;
  const chars = [...text];
  return chars.slice(at[m.index], at[m.index + m[0].length - 1] + 1).join('');
}

/** "Libre de azúcar" (sin azúcar): less than 0.5 g of sugars per serving (RSA art. 120, strict reading). */
export const SUGAR_FREE_MAX_G_PER_SERVING = 0.5;

const HEALTH_WORDS = /\b(saludables?|san[oa]s?|bienestar|cardioprotect\w*|protege\w*|previene\w*|fortalece\w*|inmun\w*)\b/;
const NO_SUGAR = /\bsin azucar(es)?\b(?! a[nñ]adid)/;
const NO_ADDED_SUGAR = /\bsin azucar(es)? a[nñ]adid/;
const NO_SALT = /\bsin (sal|sodio)\b/;
// Health uses or doses (18-12-2026): no therapeutic effects or posology on a food label (RSA art. 110); declaring a
// health property also makes the nutrition table mandatory (art. 114), so an exempt infusion would lose its exemption.
const HEALTH_USE = /\b(diuretic[oa]s?|depurativ[oa]s?|adelgaz\w*|curativ[oa]s?|cura[nr]?|curar\w*|alivi\w*|desintoxic\w*|detox|medicinal(es)?|terapeutic[oa]s?|antiinflamatori[oa]s?|quema ?grasas?|dosis|(tazas?|veces|capsulas?) (al|por) dia)\b/;

/** Descriptors of the same nutrient as each seal: not allowed together with that seal. */
const SAME_NUTRIENT = {
  energy: /\b(light|liviano|baj[oa] en (calorias|energia)|reducid[oa] en (calorias|energia)|sin calorias|libre de (calorias|energia))\b/,
  sugars: /\b(light|sin azucar(es)?|baj[oa] en azucar(es)?|reducid[oa] en azucar(es)?|libre de azucar(es)?)\b/,
  saturated_fat: /\b(light|sin grasas?|baj[oa] en grasas?|reducid[oa] en grasas?|libre de grasas?)\b/,
  sodium: /\b(light|sin (sal|sodio)|baj[oa] en (sal|sodio)|reducid[oa] en (sal|sodio)|libre de (sal|sodio))\b/,
};

/**
 * texts: [{ where, text }]; dueSeals: seal ids; added: Set of 'sugar' | 'fat' | 'sodium';
 * sugarsPerServing: grams (or undefined).
 * Returns [{ check, where, text, seal? }].
 */
export function checkClaims(texts, { dueSeals, added, sugarsPerServing }) {
  const found = [];
  for (const { where, text } of texts) {
    if (!text) continue;
    const t = normalize(text);
    if (dueSeals.length && HEALTH_WORDS.test(t)) found.push({ check: 'claim_health', where, text });
    if (NO_SUGAR.test(t) && (added.has('sugar') || (sugarsPerServing ?? 0) >= SUGAR_FREE_MAX_G_PER_SERVING)) {
      found.push({ check: added.has('sugar') ? 'claim_no_sugar_added' : 'claim_no_sugar_natural', where, text });
    }
    // «Sin azúcar añadida» (18-12-2026): the app never writes it and warns wherever it appears, because it would also
    // need «este alimento no es libre en calorías» (art. 120); if it is false too, that warning comes first.
    if (NO_ADDED_SUGAR.test(t)) found.push({ check: added.has('sugar') ? 'claim_no_added_sugar_false' : 'claim_no_added_sugar_phrase', where, text });
    if (HEALTH_USE.test(t)) found.push({ check: 'claim_health_use', where, text, word: matchIn(text, HEALTH_USE) });
    if (NO_SALT.test(t) && added.has('sodium')) found.push({ check: 'claim_no_salt_false', where, text });
    for (const seal of dueSeals) {
      if (SAME_NUTRIENT[seal]?.test(t)) found.push({ check: 'claim_same_nutrient', seal, where, text });
    }
  }
  return found;
}

// Chocolate (RSA art. 398 and 399, 18-12-2026): chocolate has cocoa butter; a coating without it is a substitute and
// must say «sabor a chocolate». Only checked on the supplier's ingredients (photos of the bag), not on internet data.
const CHOCOLATE = /\bchocolate\b/;
const FLAVOR = /\bsabor (a |de )?chocolate\b/;
/** True when the texts call it chocolate but the supplier's ingredients have no cocoa butter. */
export function chocolateWithoutCocoaButter(texts, ingredients) {
  if (!ingredients) return false;
  const named = texts.some((x) => x && CHOCOLATE.test(normalize(x)) && !FLAVOR.test(normalize(x)));
  return named && !/\bmanteca de cacao\b/.test(normalize(ingredients));
}

// Exemption from the nutrition table (RSA art. 115 b ii, 18-12-2026): stimulants or «fruitivos» (tea, herbs, flowers)
// with no other ingredients and spices alone or mixed with no other ingredients. Any of these words in the ingredients
// means another ingredient (strict reading): then the table is mandatory.
const NOT_ONLY_PLANTS = /\b(aromas?|aromatizantes?|saborizantes?|sabores?|esencias?|azucar(es)?|jarabes?|miel|sal|edulcorantes?|sucralosa|stevia|colorantes?|acidos?|acidulantes?|conservantes?|sorbato|benzoato|leche|cacao|chocolate|dextrosa|maltodextrina|glucosa|fructosa|aceites?|confitad[oa]s?|caramel\w*)\b/g;
/** Words in the ingredients that are not only plants (for an exempt infusion or spice). */
export function notOnlyPlants(ingredients) {
  if (!ingredients) return [];
  return [...new Set(normalize(ingredients.replace(/[{}]/g, '')).match(NOT_ONLY_PLANTS) ?? [])];
}
