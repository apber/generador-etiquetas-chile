// Texto corto de un aviso para la usuaria y el nombre de su botón.
import { T } from '../textos.js';
import { nutrientName } from '../../src/i18n/es.js';
import { codigoBase } from './buscar.js';

export function textoAviso(a) {
  const A = T.avisos;
  const base = codigoBase(a.code);
  // En una mezcla, el dato que falta es de un ingrediente: el texto del sistema lo nombra
  if (a.code.includes('/') && base.startsWith('missing')) return { texto: a.message || A.otro, accion: A.completar };
  if (base === 'missing_may_contain' || base === 'missing_contains' || base === 'missing_origin') return { texto: A[base], accion: A.completar };
  if (base === 'missing_ingredients' || base === 'missing_serving') return { texto: A[base], accion: A.revisar };
  if (base === 'missing_nutrient') return { texto: A.missing_nutrient(a.params?.key ? nutrientName(a.params.key) : 'un dato'), accion: A.revisar };
  if (base.startsWith('inconsistent')) return { texto: A.inconsistent, accion: A.revisar };
  if (base.startsWith('claim')) return { texto: A.claim, accion: A.revisar };
  return { texto: a.message || A.otro, accion: A.revisar };
}
