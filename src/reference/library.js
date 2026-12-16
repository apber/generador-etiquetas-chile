// Biblioteca de alimentos revisados (data/reference-foods.json; la empresa puede sumar los suyos en
// referencias/alimentos.json de su carpeta de datos). Se busca por el nombre completo: «Almendras con chocolate» no es
// «almendras».

/** Nombre sin tildes, mayúsculas ni palabras que no cambian el alimento. */
export const normalName = (x) => String(x ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(a granel|natural(es)?|premium|seleccionad[oa]s?|de primera)\b/g, ' ').replace(/\s+/g, ' ').trim();

const complete = (f) => ({ ...f, source: f.source ?? {
  from: `USDA FoodData Central, SR Legacy: «${f.usda.description}» (NDB ${f.usda.ndb})`,
  note: 'Datos de internet: valores típicos por 100 g, dominio público. H. de C. disponibles = totales − fibra; energía = 4·proteínas + 4·H. de C. disponibles + 9·grasas.',
} });

/** El alimento con ese nombre, o null. lists: las bibliotecas, la de la empresa primero. */
export function findFood(name, ...lists) {
  const q = normalName(name);
  if (!q) return null;
  for (const foods of lists) {
    const f = (foods ?? []).find((x) => [x.name, ...(x.also ?? [])].some((n) => normalName(n) === q));
    if (f) return complete(f);
  }
  return null;
}
