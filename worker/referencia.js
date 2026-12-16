// «Rellenar con datos de internet»: busca un alimento que no está en la biblioteca (src/reference/search.js). Lo usan el
// Worker y el servidor local. La clave de USDA (gratis, api.data.gov) es un secreto del servidor: USDA_API_KEY.
import { searchReference } from '../src/reference/search.js';

const MAX_NOMBRE = 80;
export async function buscarReferencia(cuerpo, { clave, fetchImpl }) {
  const nombre = String(cuerpo?.nombre ?? '').replace(/\s+/g, ' ').trim();
  if (!nombre || nombre.length > MAX_NOMBRE) return { status: 'not_found', detail: 'Falta el nombre.' };
  try {
    return await searchReference(nombre, { apiKey: clave, fetchImpl });
  } catch (e) {
    return { status: 'unavailable', detail: String(e.message ?? e) };
  }
}
