// Sacar un archivo de la app: guardarlo en Descargas o compartirlo con la ventana del teléfono (el PDF de la hoja y el logo).

let ultimo = { nombre: null, hora: 0 };
/** Guarda un archivo en Descargas. Dos toques seguidos guardan uno solo. */
export function guardarArchivo(blob, nombre) {
  if (ultimo.nombre === nombre && Date.now() - ultimo.hora < 1500) return;
  ultimo = { nombre, hora: Date.now() };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** Abre la ventana de compartir del teléfono (WhatsApp, correo…); si el navegador no la tiene, lo guarda. */
export async function compartirArchivo(blob, nombre) {
  const f = new File([blob], nombre, { type: blob.type });
  if (!navigator.canShare?.({ files: [f] })) { guardarArchivo(blob, nombre); return; }
  try { await navigator.share({ files: [f], title: nombre }); } catch { /* cancelado */ }
}
