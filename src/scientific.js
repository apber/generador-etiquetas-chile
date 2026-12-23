// Scientific names in an ingredient list: they print in italics (23-12-2026, decisiones-3 (71) C). Only names from
// this list and from reference/plants.js are recognized, because a pattern («Capital lowercase») would also catch
// «(Harina integral)» or «Rosa mosqueta». A name that is not here prints as it is written: nothing else depends on it.

import { PLANTS } from './reference/plants.js';

// Genus → species: what is sold as nuts, seeds, dried fruit, infusions, spices and their coatings (yogurt cultures)
const SPECIES = {
  Achillea: 'millefolium', Actinidia: 'chinensis deliciosa', Allium: 'cepa sativum', Aloysia: 'triphylla', Althaea: 'officinalis',
  Amaranthus: 'caudatus cruentus hypochondriacus', Anacardium: 'occidentale', Ananas: 'comosus', Arachis: 'hypogaea',
  Araucaria: 'araucana', Aristotelia: 'chilensis', Aronia: 'melanocarpa', Arthrospira: 'maxima platensis', Avena: 'sativa',
  Bacillus: 'coagulans subtilis', Berberis: 'buxifolia microphylla', Bertholletia: 'excelsa', Beta: 'vulgaris',
  Bifidobacterium: 'animalis bifidum breve lactis longum', Brassica: 'juncea nigra', Cannabis: 'sativa',
  Capsicum: 'annuum chinense frutescens', Carica: 'papaya', Carthamus: 'tinctorius', Carum: 'carvi', Carya: 'illinoinensis',
  Castanea: 'sativa', Centaurea: 'cyanus', Ceratonia: 'siliqua', Chamaemelum: 'nobile', Chenopodium: 'quinoa', Chlorella: 'vulgaris',
  Cicer: 'arietinum', Cinnamomum: 'burmannii cassia verum zeylanicum', Citrus: 'aurantium bergamia limon paradisi reticulata sinensis',
  Cocos: 'nucifera', Coffea: 'arabica canephora', Corylus: 'avellana', Cucurbita: 'maxima moschata pepo', Echinacea: 'angustifolia purpurea',
  Equisetum: 'arvense giganteum hyemale', Eucalyptus: 'globulus', Euterpe: 'oleracea', Fagopyrum: 'esculentum', Ficus: 'carica',
  Fragaria: 'ananassa chiloensis vesca', Gevuina: 'avellana', Glycine: 'max', Glycyrrhiza: 'glabra', Haplopappus: 'baylahuen',
  Helianthus: 'annuus', Hippophae: 'rhamnoides', Hordeum: 'vulgare', Jasminum: 'officinale sambac', Juglans: 'regia',
  Lactobacillus: 'acidophilus bulgaricus casei delbrueckii paracasei plantarum rhamnosus', Lavandula: 'angustifolia officinalis',
  Lens: 'culinaris', Lepidium: 'meyenii', Linum: 'usitatissimum', Lippia: 'citriodora', Lycium: 'barbarum chinense', Macadamia: 'integrifolia tetraphylla',
  Malus: 'domestica', Malva: 'sylvestris', Mangifera: 'indica', Matricaria: 'chamomilla', Mentha: 'pulegium', Morus: 'alba nigra', Musa: 'acuminata paradisiaca sapientum',
  Myrciaria: 'dubia', Nigella: 'sativa', Olea: 'europaea', Origanum: 'majorana', Oryza: 'sativa', Panax: 'ginseng', Papaver: 'rhoeas somniferum',
  Passiflora: 'edulis incarnata', Persea: 'americana', Petroselinum: 'crispum', Phaseolus: 'vulgaris', Phoenix: 'dactylifera',
  Physalis: 'peruviana', Pimenta: 'dioica', Pinus: 'pinea', Pistacia: 'vera', Pisum: 'sativum', Plantago: 'lanceolata ovata psyllium',
  Plukenetia: 'volubilis', Pouteria: 'lucuma', Prosopis: 'chilensis', Prunus: 'amygdalus armeniaca avium cerasus domestica dulcis persica',
  Psidium: 'guajava', Punica: 'granatum', Pyrus: 'communis', Rosa: 'canina centifolia damascena eglanteria moschata rubiginosa',
  Rubus: 'fruticosus idaeus ulmifolius', Saccharomyces: 'cerevisiae', Salvia: 'hispanica rosmarinus', Sambucus: 'nigra', Schinus: 'molle terebinthifolia',
  Secale: 'cereale', Sesamum: 'indicum', Sinapis: 'alba', Smallanthus: 'sonchifolius', Spirulina: 'maxima platensis', Stevia: 'rebaudiana',
  Streptococcus: 'thermophilus', Tamarindus: 'indica', Theobroma: 'cacao', Tilia: 'cordata platyphyllos tomentosa', Trigonella: 'foenum-graecum',
  Triticum: 'aestivum durum', Ugni: 'molinae', Urtica: 'urens', Vaccinium: 'corymbosum macrocarpon myrtillus', Valeriana: 'officinalis',
  Vanilla: 'planifolia', Vicia: 'faba', Vitis: 'vinifera', Zea: 'mays', Ziziphus: 'jujuba',
};

// Genera and «genus species» in lowercase, without the «x» of a hybrid («sp.» is only the genus)
const genera = new Set(), species = new Set();
for (const [genus, epithet] of [
  ...Object.entries(SPECIES).flatMap(([g, list]) => list.split(' ').map((e) => [g, e])),
  ...PLANTS.map((p) => p.scientific.split(' ')).map((w) => [w[0], w.at(-1)]),
]) {
  genera.add(genus.toLowerCase());
  species.add(`${genus} ${epithet}`.toLowerCase());
}

/**
 * The parts of the scientific names in a text that go in italics: [{ start, end, text }], in order. The genus and the
 * species do; «sp.», the «x» of a hybrid and the author do not. text is the name as it is written: the genus with a
 * capital and the species without (a label read in capitals is stored in lowercase).
 */
export function scientificParts(text) {
  const out = [];
  const re = /(?<![\p{L}\d-])([a-z]+)(\s+)([x×]\s*(?=[a-z]))?(spp?\b\.?|[a-z]+(?:-[a-z]+)?)(?![\p{L}\d-])/giu;
  for (let m; (m = re.exec(text));) {
    const [, g, space, hybrid = '', e] = m;
    const genus = g[0].toUpperCase() + g.slice(1).toLowerCase(), epithet = e.toLowerCase();
    const at = m.index + g.length + space.length + hybrid.length;
    if (/^spp?\.?$/.test(epithet) && genera.has(g.toLowerCase())) out.push({ start: m.index, end: m.index + g.length, text: genus });
    else if (species.has(`${g} ${e}`.toLowerCase())) {
      if (hybrid) out.push({ start: m.index, end: m.index + g.length, text: genus }, { start: at, end: at + e.length, text: epithet });
      else out.push({ start: m.index, end: at + e.length, text: `${genus}${space}${epithet}` });
    } else re.lastIndex = m.index + g.length;   // the second word may be the genus
  }
  return out;
}

/** «manzanilla (Matricaria recutita)»: one ingredient with its species in parentheses, and nothing else. */
export function isNameWithSpecies(item) {
  const m = /^[^()]+\(([^()]+)\)$/.exec(item.replace(/[{}]/g, '').trim());
  return Boolean(m) && scientificParts(m[1])[0]?.start === 0 && !m[1].includes(',');
}
