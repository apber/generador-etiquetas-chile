// Product records that travel from the test copy of the app to the company's (24-12-2026; app/js/envios.js): what goes, what
// stays as the company has it, and a fingerprint of the data to know what differs between the two copies. And before that,
// from a .zip to the test copy (25-12-2026; app/js/cargar-fichas.js). A record is the products/<id>.json file as saved (not
// the working record of the app). Pure functions, for the browser and Node.

import { withoutPlantGuess, workingRecord } from './working-record.js';
import { sha256Hex } from './app-label.js';

/** What each copy decides for itself: weights and barcodes, ring color, what the label carries and the last print. */
const OWN = ['presentations', 'ring_color', 'label_parts', 'confirmed_alerts', 'last_print'];

/** What the fingerprint compares, by the part a person would recognize. */
const PARTS = {
  name: (p) => p.product_name,
  texts: (p) => [p.description, p.highlight?.length ? p.highlight : null],
  composition: (p) => p.composition,
  nutrition: (p) => [p.nutrition, p.nutrition_exempt],
  recipe: (p) => p.recipe,
  // A value still to be confirmed is not the same as a confirmed one; of the sources, only what the app shows or uses
  other: (p) => [p.type, p.status, Object.entries(p.field_states ?? {}).filter(([, s]) => s !== 'confirmed').sort(),
    p.nutrition_reference?.nutrition, (p.sources ?? []).map(({ id, level, kind, from }) => [id, level, kind, from])],
};

/** The same value written in one way: sorted keys, without empty data or the source of each datum. */
function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v === null || typeof v !== 'object') return v ?? null;
  const out = {};
  for (const k of Object.keys(v).sort()) {
    if (k === 'source' || k === 'field_sources') continue;
    const c = canonical(v[k]);
    if (c !== null && !(typeof c === 'object' && !Array.isArray(c) && !Object.keys(c).length)) out[k] = c;
  }
  return out;
}

/** Does the record have no data yet? (Ingredients the app put from the name of a plant do not count.) */
export const isEmptyRecord = (p) => withoutPlantGuess(p).status === 'pending';

/** Did someone type or read data in that copy of the app? (Sending the record would replace them.) */
export const editedInApp = (p) => Boolean(p.reading) || (p.sources ?? []).some((s) => s.id === 'app');

/** Fingerprint of the data of a record: { name, texts, composition, nutrition, recipe, other }. */
export async function fingerprint(record) {
  const p = withoutPlantGuess(record);
  const out = {};
  for (const [part, of] of Object.entries(PARTS)) out[part] = (await sha256Hex(JSON.stringify(canonical(of(p))))).slice(0, 12);
  return out;
}
/** A whole fingerprint as one text. */
export const fingerprintText = (f) => Object.values(f).join('-');
/** Parts that differ between two fingerprints. */
export const differingParts = (a, b) => Object.keys(PARTS).filter((k) => a[k] !== b[k]);

/**
 * The record as it is sent: without its last print, the photo reading it came from (the photos do not travel) or the
 * ingredients the app put from the name of a plant (the other copy puts its own).
 */
export function recordToSend(record) {
  const { last_print, reading, ...sent } = withoutPlantGuess(record);
  return sent;
}

/**
 * The record as it stays in the company's copy. mine: the one there, or null; sent: recordToSend of the other one.
 * What the company decided for itself is kept. In a new product, a barcode or a ring color that another product there
 * already has is not repeated. products: the records there; freeColor: the first free ring color, or null.
 */
export function receiveRecord(mine, sent, { products = [], freeColor = null } = {}) {
  const others = products.filter((p) => p.id !== sent.id);
  const barcodes = new Set(others.flatMap((p) => (p.presentations ?? []).map((x) => x.barcode)).filter(Boolean));
  const color = (p) => p.ring_color?.toUpperCase();
  const colorTaken = Boolean(sent.ring_color) && others.some((p) => color(p) === color(sent));
  const next = { ...sent, ring_color: colorTaken ? freeColor : sent.ring_color ?? null,
    presentations: sent.presentations.map((x) => (barcodes.has(x.barcode) ? { ...x, barcode: null, barcode_source: null } : x)) };
  for (const k of OWN) if (mine?.[k] != null) next[k] = mine[k];
  return next;
}

// ---- From a .zip to the test copy ----

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;   // it is also the name of its file
const TYPES = ['simple', 'mix', 'management_only'], STATUSES = ['active', 'inactive', 'pending'];

/** Does this look like a product record? (its identity and what every screen needs; the app also tries its label) */
const isRecord = (p) => ID.test(p?.id ?? '') && typeof p.product_name === 'string' && Boolean(p.product_name.trim()) && TYPES.includes(p.type)
  && STATUSES.includes(p.status) && Array.isArray(p.presentations) && p.presentations.length > 0 && p.presentations.every((x) => x?.net_weight_g > 0);

/**
 * The records in a .zip: the files of its products/ folder or, if it has none, every .json. files: [{ name, bytes }].
 * Returns { records, bad: [{ name, why }], others }: bad = files that cannot be used ('json': unreadable; 'record': not a
 * product record; 'repeated': its product came before); others = how many files are something else.
 */
export function recordsIn(files) {
  const json = files.filter((f) => /\.json$/i.test(f.name));
  const inFolder = json.filter((f) => /(^|\/)products\/[^/]+$/.test(f.name));
  const candidates = inFolder.length ? inFolder : json;
  const records = [], bad = [];
  for (const { name, bytes } of candidates) {
    let p;
    try { p = JSON.parse(new TextDecoder().decode(bytes)); } catch { bad.push({ name, why: 'json' }); continue; }
    if (!isRecord(p)) bad.push({ name, why: 'record' });
    else if (records.some((r) => r.id === p.id)) bad.push({ name, why: 'repeated' });
    else records.push(p);
  }
  return { records, bad, others: files.length - candidates.length };
}

/**
 * The record as it stays in the test copy when it is loaded from a file. The file wins, also in weights, barcodes and
 * color; what it does not say of that (or of the last print) stays as it is here. mine: the one here, or null.
 */
export function loadRecord(mine, file) {
  const next = { ...file };
  for (const k of OWN) if (next[k] == null && mine?.[k] != null) next[k] = mine[k];
  return next;
}

/** Fields that another part compares, or that do not matter (how it was read, its last print). */
const COMPARED = new Set(['product_name', 'description', 'highlight', 'composition', 'nutrition', 'nutrition_exempt', 'recipe', 'type', 'status',
  'field_states', 'nutrition_reference', 'sources', 'reading', ...OWN]);
/** What a file can change: the data, what each copy decides and any field this list does not know yet. */
const FILE_PARTS = { ...PARTS, weights: (p) => p.presentations, color: (p) => p.ring_color?.toUpperCase(), label: (p) => [p.label_parts, p.confirmed_alerts],
  other: (p) => [...PARTS.other(p), Object.entries(p).filter(([k]) => !COMPARED.has(k)).sort()] };

/** Parts of a record that change if next (loadRecord) replaces mine. */
export function changedParts(mine, next) {
  // A record without data compares the same whether or not the app has saved it with its empty fields
  const [a, b] = [mine, next].map((p) => withoutPlantGuess(workingRecord(p)));
  return Object.entries(FILE_PARTS).filter(([, of]) => JSON.stringify(canonical(of(a))) !== JSON.stringify(canonical(of(b)))).map(([k]) => k);
}
