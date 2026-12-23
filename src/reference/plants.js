// Hierbas, infusiones y especias que se venden solas (23-12-2026, decisiones-3 (70) 4 B y 5 B): la app las reconoce por
// el nombre del producto (o por el nombre científico), escribe INGREDIENTES con la especie y sabe que no necesitan tabla
// (RSA art. 115 b ii). Solo el nombre completo: «Té verde con jengibre» o «Jengibre confitado» no son «jengibre».
//
// Nombres científicos: Listado de Medicamentos Herbarios Tradicionales del MINSAL (Res. 522/2007, resumen de la SEREMI
// de Arica y Parinacota, 2013) para las que están ahí; las demás, reglamentaciones españolas de especies para infusiones
// (RD 3176/1983) y de especias (RD 2242/1984) y lista de especias del Codex. «sp.» = en el comercio se vende más de una
// especie con ese nombre y solo el proveedor sabe cuál es. No están las de uso solo medicinal, las que llevan alérgenos
// (mostaza) ni las que suelen traer sal o aceite (ají de color, merkén).

import { normalName } from './library.js';

const p = (kind) => ([name, scientific, ...also]) => ({ name, scientific, kind, also });
export const PLANTS = [
  ...[
    ['flor de Jamaica', 'Hibiscus sabdariffa', 'jamaica', 'hibisco', 'hibiscus'],
    ['cola de caballo', 'Equisetum sp.', 'equisetum'],
    ['limpiaplata', 'Equisetum bogotense', 'yerba de la plata', 'hierba de la plata'],
    ['manzanilla', 'Matricaria recutita', 'camomila', 'matricaria chamomilla'],
    ['menta', 'Mentha sp.'],
    ['menta piperita', 'Mentha x piperita', 'menta negra', 'mentha piperita'],
    ['hierbabuena', 'Mentha spicata', 'hierba buena', 'yerba buena'],
    ['boldo', 'Peumus boldus'],
    ['cedrón', 'Aloysia citrodora', 'aloysia triphylla', 'lippia citriodora'],
    ['melisa', 'Melissa officinalis'],
    ['toronjil', 'Melissa officinalis'],
    ['tilo', 'Tilia sp.'],
    ['matico', 'Buddleja globosa'],
    ['llantén', 'Plantago major'],
    ['ortiga', 'Urtica dioica'],
    ['lavanda', 'Lavandula sp.'],
    ['caléndula', 'Calendula officinalis'],
    ['diente de león', 'Taraxacum officinale'],
    ['rosa mosqueta', 'Rosa sp.', 'mosqueta'],
    ['hierba limón', 'Cymbopogon citratus', 'limoncillo', 'lemongrass', 'lemon grass'],
    ['rooibos', 'Aspalathus linearis'],
    ['moringa', 'Moringa oleifera'],
    ['yerba mate', 'Ilex paraguariensis'],
    ['té verde', 'Camellia sinensis'], ['té negro', 'Camellia sinensis'], ['té rojo', 'Camellia sinensis'],
    ['té blanco', 'Camellia sinensis'], ['té', 'Camellia sinensis'],
  ].map(p('stimulant')),
  ...[
    ['anís estrellado', 'Illicium verum', 'anís estrella'],
    ['anís', 'Pimpinella anisum', 'anís verde'],
    ['canela', 'Cinnamomum sp.'],
    ['clavo de olor', 'Syzygium aromaticum', 'clavo', 'clavos', 'clavos de olor'],
    ['comino', 'Cuminum cyminum'],
    ['orégano', 'Origanum vulgare'],
    ['laurel', 'Laurus nobilis'],
    ['pimienta negra', 'Piper nigrum'], ['pimienta blanca', 'Piper nigrum'],
    ['cúrcuma', 'Curcuma longa'],
    ['jengibre', 'Zingiber officinale'],
    ['nuez moscada', 'Myristica fragrans'],
    ['cardamomo', 'Elettaria cardamomum'],
    ['tomillo', 'Thymus vulgaris'],
    ['albahaca', 'Ocimum basilicum'],
    ['romero', 'Rosmarinus officinalis', 'salvia rosmarinus'],
    ['salvia', 'Salvia officinalis'],
    ['semillas de cilantro', 'Coriandrum sativum', 'cilantro', 'coriandro'],
    ['hinojo', 'Foeniculum vulgare'],
    ['eneldo', 'Anethum graveolens'],
    ['azafrán', 'Crocus sativus'],
  ].map(p('spice')),
];

// Lo que el nombre puede llevar además de la planta. La parte y la forma se conservan en INGREDIENTES («hojas de menta»,
// «canela molida»); «té de…» o «infusión de…» dicen cómo se usa, no qué es, y se quitan.
const USE = /^(te|infusion|tisana|agua) de /;
const PART = /^(hojas?|flor|flores|ramas?|raiz|semillas?|petalos) de /;
const PART_ES = { raiz: 'raíz', petalos: 'pétalos' };
const FORM_RE = / ((?:molid|enter|sec|deshidratad|picad)[oa]s?|en (?:polvo|rama|grano|hojas|flor))$/;

const byName = new Map();
for (const x of PLANTS) for (const n of [x.name, x.scientific, ...x.also]) if (!byName.has(normalName(n))) byName.set(normalName(n), x);

/**
 * La planta de un producto por su nombre, o null: { name, scientific, kind ('stimulant' | 'spice'), ingredients }.
 * ingredients: el texto de INGREDIENTES, p. ej. «flor de Jamaica (Hibiscus sabdariffa)».
 */
export function findPlant(productName) {
  let q = normalName(productName);
  let forma = '', parte = '';
  const directa = () => byName.get(q);
  if (!directa()) {
    q = q.replace(USE, '');
    for (let m; !directa() && (m = FORM_RE.exec(q));) { forma = ` ${m[1]}${forma}`; q = q.slice(0, m.index); }
    const m = !directa() && PART.exec(q);
    if (m) { parte = `${PART_ES[m[1]] ?? m[1]} de `; q = q.slice(m[0].length); }
  }
  const x = directa();
  return x ? { name: x.name, scientific: x.scientific, kind: x.kind, ingredients: `${parte}${x.name}${forma} (${x.scientific})` } : null;
}
