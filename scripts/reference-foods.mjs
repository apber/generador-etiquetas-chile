// Arma data/reference-foods.json: la biblioteca de alimentos revisados de «Rellenar con datos de internet».
// Tabla: USDA National Nutrient Database for Standard Reference, SR28 (dominio público), desde la copia del paquete npm
// fda-nutrient-database. Uso (solo al agregar o corregir alimentos):
//   npm pack fda-nutrient-database && tar xzf fda-nutrient-database-*.tgz
//   node scripts/reference-foods.mjs package/data/ABBREV.txt
// H. de C. disponibles = totales − fibra; energía = 4·proteínas + 4·H. de C. disponibles + 9·grasas (la de USDA cuenta
// la fibra); trans y colesterol de un alimento vegetal: 0 (la tabla abreviada no trae trans).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { roundHalfUp } from '../src/rounding.js';

const CUARTO = [30, '¼ taza'], CUCH3 = [30, '3 cucharadas'], CUCH2 = [24, '2 cucharadas'];
// [NDB, nombre para la persona, [otros nombres], ingredientes ({alérgenos}), contiene, porción, añadido]
const F = (ndb, nombre, otros, ingredientes, contiene, porcion, anadido = []) => ({ ndb, nombre, otros, ingredientes, contiene, porcion, anadido });
const SO2 = ', {anhídrido sulfuroso}';
const FOODS = [
  F('12061', 'almendras', ['almendras naturales', 'almendras crudas'], '{almendras}', ['almond'], CUARTO),
  F('12063', 'almendras tostadas', ['almendras tostadas sin sal'], '{almendras}', ['almond'], CUARTO),
  F('12155', 'nueces', ['nuez mariposa', 'nueces mariposa', 'nueces sin cáscara'], '{nueces}', ['walnut'], CUARTO),
  F('12078', 'nuez de Brasil', ['nueces de brasil', 'castaña de pará', 'castañas de pará'], '{nueces de Brasil}', ['brazil_nut'], [30, '6 unidades']),
  F('12120', 'avellanas europeas', ['avellana europea'], '{avellanas}', ['hazelnut'], CUARTO),
  F('12142', 'nueces pecán', ['pecanas', 'nuez pecán', 'nueces pecanas', 'nuez pecana'], '{nueces pecán}', ['pecan'], CUARTO),
  F('12131', 'macadamias', ['macadamia', 'nueces de macadamia', 'nuez de macadamia'], '{nueces de macadamia}', ['macadamia'], CUARTO),
  F('12087', 'castañas de cajú crudas', ['castaña de cajú cruda', 'cajú crudo'], '{castañas de cajú}', ['cashew'], CUARTO),
  F('12085', 'castañas de cajú', ['castañas de cajú sin sal', 'castaña de cajú', 'castañas de cajú tostadas', 'cajú', 'cajú sin sal'], '{castañas de cajú}', ['cashew'], CUARTO),
  F('12585', 'castañas de cajú con sal', ['castaña de cajú con sal', 'cajú con sal'], '{castañas de cajú}, sal', ['cashew'], CUARTO, [['sodium', 'sal']]),
  F('12152', 'pistachos sin sal', ['pistachos', 'pistacho', 'pistachos tostados sin sal'], '{pistachos}', ['pistachio'], CUARTO),
  F('12652', 'pistachos con sal', ['pistacho con sal', 'pistachos tostados con sal'], '{pistachos}, sal', ['pistachio'], CUARTO, [['sodium', 'sal']]),
  F('12147', 'piñones europeos', ['piñón europeo'], 'piñones', [], CUARTO),
  F('16087', 'maní crudo', ['maní natural'], '{maní}', ['peanut'], CUARTO),
  F('16390', 'maní sin sal', ['maní tostado sin sal', 'maní tostado', 'maní'], '{maní}', ['peanut'], CUARTO),
  F('16090', 'maní con sal', ['maní tostado con sal', 'maní salado', 'maní tostado salado'], '{maní}, sal', ['peanut'], CUARTO, [['sodium', 'sal']]),
  F('09298', 'pasas morenas', ['pasas', 'pasa morena', 'pasas negras'], 'pasas', [], CUARTO),
  F('09297', 'pasas rubias', ['pasa rubia', 'pasas doradas'], `pasas${SO2}`, ['sulphites'], CUARTO),
  F('09085', 'pasas corinto', ['pasa corinto', 'pasas de corinto'], 'pasas', [], CUARTO),
  F('09291', 'ciruelas sin carozo', ['ciruelas secas', 'ciruelas deshidratadas', 'ciruelas secas sin carozo', 'ciruelas'], 'ciruelas, sorbato de potasio', [], CUARTO),
  F('09032', 'damascos', ['damascos secos', 'damascos deshidratados', 'damasco turco', 'damascos turcos'], `damascos${SO2}`, ['sulphites'], CUARTO),
  F('09087', 'dátiles', ['dátil', 'dátiles sin carozo'], 'dátiles', [], [30, '4 unidades']),
  F('09421', 'dátiles medjool', ['dátil medjool'], 'dátiles', [], [24, '1 unidad']),
  F('09094', 'higos', ['higos secos', 'higos deshidratados', 'higos tiernizados'], 'higos', [], [30, '3 unidades']),
  F('09246', 'huesillos', ['duraznos deshidratados', 'duraznos secos'], `duraznos deshidratados${SO2}`, ['sulphites'], [30, '2 unidades']),
  F('09011', 'manzana deshidratada', ['manzanas deshidratadas', 'manzanas secas', 'manzana seca', 'chips de manzana'], `manzanas${SO2}`, ['sulphites'], CUARTO),
  F('09259', 'peras deshidratadas', ['pera deshidratada', 'peras secas'], `peras${SO2}`, ['sulphites'], CUARTO),
  F('09110', 'goji', ['bayas de goji', 'berries de goji', 'goji berries'], 'bayas de goji', [], CUCH3),
  F('12108', 'coco rallado', ['coco rallado sin azúcar', 'coco deshidratado', 'coco seco'], 'coco', [], CUCH3),
  F('12006', 'chía', ['semillas de chía', 'semilla de chía'], 'semillas de chía', [], CUCH2),
  F('12023', 'sésamo', ['semillas de sésamo', 'semilla de sésamo', 'ajonjolí'], '{semillas de sésamo}', ['sesame'], [18, '2 cucharadas']),
  F('12036', 'semillas de maravilla', ['semilla de maravilla', 'maravilla', 'semillas de girasol', 'semilla de girasol'], 'semillas de maravilla', [], [18, '2 cucharadas']),
  F('12014', 'semillas de zapallo', ['semilla de zapallo', 'pepas de zapallo', 'semillas de calabaza'], 'semillas de zapallo', [], [18, '2 cucharadas']),
  F('12220', 'linaza', ['semillas de linaza', 'semilla de linaza', 'semillas de lino', 'linaza entera'], 'semillas de linaza', [], [16, '2 cucharadas']),
  F('12012', 'semillas de cáñamo', ['cáñamo', 'semillas de cáñamo peladas', 'corazones de cáñamo'], 'semillas de cáñamo peladas', [], CUCH3),
  F('02033', 'semillas de amapola', ['semilla de amapola', 'amapola'], 'semillas de amapola', [], [9, '1 cucharada']),
  F('20001', 'amaranto', ['semillas de amaranto'], 'amaranto', [], [45, '¼ taza en crudo']),
  F('16069', 'lentejas', [], 'lentejas', [], [50, '¼ taza en crudo']),
  F('16056', 'garbanzos', [], 'garbanzos', [], [50, '¼ taza en crudo']),
  F('19165', 'cacao en polvo', ['cacao amargo', 'cacao en polvo sin azúcar'], 'cacao en polvo', [], [5, '1 cucharada']),
];

const txt = readFileSync(process.argv[2], 'latin1');
const filas = new Map(txt.split(/\r?\n/).filter(Boolean).map((l) => { const c = l.split('^').map((x) => x.replace(/^~|~$/g, '')); return [c[0], c]; }));
const r1 = (v) => roundHalfUp(v, 1);
const foods = FOODS.map((f) => {
  const c = filas.get(f.ndb);
  if (!c) throw new Error(`${f.nombre}: no está ${f.ndb}`);
  const n = (i) => (c.at(i) === '' ? null : Number(c.at(i)));
  const [prot, grasa, hc, fibra, azucar, sodio] = [4, 5, 7, 8, 9, 15].map(n);
  const [sat, mono, poli] = [-9, -8, -7].map(n);
  // Con muy poca grasa, la tabla puede no traer su desglose (no es obligatorio): esas filas quedan sin dato
  if ([prot, grasa, hc, fibra, sodio].some((x) => x == null) || (grasa > 1 && [sat, mono, poli].some((x) => x == null))) throw new Error(`${f.nombre}: faltan datos (${c[1]})`);
  const disp = Math.max(0, hc - fibra);
  const v = { protein_g: prot, total_fat_g: grasa, saturated_fat_g: sat, monounsaturated_fat_g: mono, polyunsaturated_fat_g: poli, trans_fat_g: 0, cholesterol_mg: 0,
    available_carbohydrates_g: disp, total_sugars_g: Math.min(azucar ?? 0, disp), dietary_fiber_g: fibra, sodium_mg: sodio };
  const per = { energy_kcal: Math.round(4 * prot + 4 * disp + 9 * grasa), ...Object.fromEntries(Object.entries(v).filter(([, x]) => x != null).map(([k, x]) => [k, r1(x)])) };
  if (azucar == null && disp > 10) throw new Error(`${f.nombre}: USDA no informa azúcares`);   // con pocos H. de C. (chía): 0
  return { name: f.nombre, also: f.otros, usda: { ndb: f.ndb, description: c[1] }, ...(azucar == null ? { sugars_not_reported: true } : {}),
    ingredients: f.ingredientes, contains: f.contiene, added: f.anadido.map(([nutrient, ingredient]) => ({ nutrient, ingredient })),
    serving: { g: f.porcion[0], household_measure: f.porcion[1] }, per_100g: per };
});
const out = { source: 'USDA National Nutrient Database for Standard Reference, Release 28 (public domain)', foods };
writeFileSync(fileURLToPath(new URL('../data/reference-foods.json', import.meta.url)), `${JSON.stringify(out, null, 1)}\n`);
console.log(`${foods.length} alimentos`);
