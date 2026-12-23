// Ingredient lists. Allergens are marked with braces {…} and print in bold; scientific names are recognized
// (scientific.js) and print in italics.

import { scientificParts, isNameWithSpecies } from './scientific.js';

/** Splits a list on the commas that are not inside parentheses. */
export function splitTopLevel(text) {
  const items = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      items.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) items.push(current.trim());
  return items;
}

/** Problems with braces or parentheses (unbalanced, nested braces). Empty if OK. */
export function formatProblems(text) {
  const problems = [];
  let paren = 0;
  let brace = 0;
  for (const ch of text) {
    if (ch === '(') paren++;
    if (ch === ')') paren--;
    if (ch === '{') { brace++; if (brace > 1) problems.push('nested_braces'); }
    if (ch === '}') brace--;
    if (paren < 0 || brace < 0) { problems.push('unbalanced'); break; }
  }
  if (paren !== 0 || brace !== 0) problems.push('unbalanced');
  return [...new Set(problems)];
}

/** True if the whole list is one ingredient marked as an allergen, e.g. "{maní}". */
export const isWholeMarked = (text) => /^\{[^{}]+\}$/.test(text.trim());

/** True if the first ingredient of the list is itself an allergen, e.g. "{pistacho} con cáscara, sal". */
export const startsWithAllergen = (text) => /^\{[^{}]+\}/.test(text.trim());

/**
 * How a component appears in a mix's ingredient list:
 *  - one ingredient, no sub-ingredients -> its name as ingredient ("almendras", bold if it was marked)
 *  - one plant with its species -> as it is, "manzanilla (Matricaria recutita)"
 *  - otherwise -> "name (its ingredients)", e.g. "pasas rubias (pasas, aceite de maravilla, {dióxido de azufre})"
 */
export function componentAsIngredient(name, ingredients) {
  const items = splitTopLevel(ingredients);
  if (items.length === 1 && !items[0].includes('(')) {
    return isWholeMarked(items[0]) ? `{${name}}` : name;
  }
  if (items.length === 1 && isNameWithSpecies(items[0])) return items[0];
  return `${name} (${ingredients})`;
}

/**
 * Splits marked text into segments for printing: [{ text, bold }], with italic: true in the scientific names (left out
 * in the rest, so the data of a label without them does not change).
 * "{maní}, sal" -> [{text:'maní', bold:true}, {text:', sal', bold:false}]
 */
export function segments(text) {
  const out = [];
  const re = /\{([^{}]*)\}/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), bold: false });
    out.push({ text: m[1], bold: true });
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ text: text.slice(last), bold: false });
  const names = scientificParts(out.map((s) => s.text).join(''));
  return names.length ? withItalics(out, names) : out;
}

/** Cuts the segments at the edges of the scientific names (one may be partly bold: «Corylus {avellana}»). */
function withItalics(segs, names) {
  const out = [];
  let start = 0;
  for (const { text, bold } of segs) {
    const end = start + text.length;
    let from = start;
    for (const n of names) {
      const a = Math.max(n.start, start), b = Math.min(n.end, end);
      if (a >= b) continue;
      if (a > from) out.push({ text: text.slice(from - start, a - start), bold });
      out.push({ text: n.text.slice(a - n.start, b - n.start), bold, italic: true });
      from = b;
    }
    if (from < end) out.push({ text: text.slice(from - start), bold });
    start = end;
  }
  return out;
}

/** Text without the braces. */
export const plainText = (text) => text.replace(/[{}]/g, '');

/** Number of words (to estimate if the list fits in the ingredients panel). */
export const wordCount = (text) => plainText(text).split(/\s+/).filter(Boolean).length;
