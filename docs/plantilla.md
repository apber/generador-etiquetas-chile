# Plantilla de la etiqueta (sobre chico)

Código: [`src/template/`](../src/template). La plantilla arma la etiqueta de un producto a partir de lo que calcula [`src/label-data.js`](../src/label-data.js) y la maqueta en un navegador con las fuentes reales. El largo del reverso cambia por producto: mide lo mínimo para que todo quepa con los márgenes y separaciones de la plantilla, sin achicar nada.

```
npx playwright install chromium        # una vez
npm run render -- <carpeta> [ids…] [--assets marca.json] [--out carpeta] [--png] [--edge straight|step] [--fold-marks right|both|none]
```

Por cada producto deja `<id>.html` (la etiqueta terminada, sin scripts, a tamaño real: 1 mm = 3,7816 px), `<id>.json` (variante elegida, largo del reverso) y, con `--png`, una imagen. Sin `--assets` usa imágenes de reemplazo (demo). Las imágenes de una marca (logo, ícono de la firma, íconos de redes, sellos oficiales) viven fuera del repositorio, en un JSON:

```json
{ "logo": "logo.jpg", "signatureIcon": "icono.png",
  "seals": { "energy": "...svg", "sugars": "...svg", "saturated_fat": "...svg", "sodium": "...svg" },
  "icons": { "instagram": "...svg", "whatsapp": "...svg", "facebook": "...png" } }
```

En el navegador (la futura app): `labelPage(datos, empresa, opciones)` de [`label.js`](../src/template/label.js) devuelve la página; al cargarla, `layoutLabel` ([`layout.js`](../src/template/layout.js)) elige la variante y deja la etiqueta lista. La maqueta se hace a escala 1: a otras escalas el navegador redondea distinto y un bloque que cabe por décimas de píxel puede quedar en otro lugar.

## La tira

| Parte | Medida |
|---|---|
| Tira | 204,25 mm (unión B): el frente sigue 4,25 mm pasado el doblez derecho (cola oculta) y el reverso, en una sola pieza, da la vuelta por el doblez izquierdo y termina sobre la cola con un borde recto, 2 mm antes del doblez (se monta 2,25 mm sobre la cola) |
| Borde del extremo libre | recto en toda la altura (v0.6.1). Opción `backEdge: 'step'` (`--edge step`): el de la v2.39, a 1,25 mm del doblez en la franja de 30 mm y 1,58 mm más adentro bajo ella (escalón), con la tira de 205,0 mm |
| Marcas de doblez | 5 trazos de 0,3 mm, solo en el doblez derecho (v0.6.1: las del izquierdo se veían si la etiqueta quedaba un poco corrida). Opción `foldMarks`: `'right'`, `'both'` o `'none'` (`--fold-marks`) |
| Frente | 100,35 mm entre las marcas de doblez × 30 mm (cara principal 30,1 cm²) |
| Reverso | largo mínimo por producto (base de cálculo: 54,5 mm), nunca menos de 39,8 mm: el borde de abajo del medallón |
| Código de barras | EAN-13 dibujado desde su número, vertical, al 80 % (21,0 × 30,6 mm) |
| QR | dibujado desde `follow_us.qr_url`, corrección M, sin logo, 9,3 mm (sin tabla, 12,4 mm; sin tabla y con código de barras, 9,8 mm) |

## Reglas del reverso

- **Secciones faltantes:** si falta un dato de una sección del panel de ingredientes (ingredientes, origen, alérgenos), la sección no se imprime; la alerta de impresión lo dice (opción `missingSections: 'placeholder'`: imprime el título con «[por confirmar]»). Si falta INGREDIENTES, la firma se alinea con la primera línea del párrafo que quede primero.
- **Destacado de una línea** (18-11-2026): va al tamaño de la descripción (8 px) si cabe en una línea de 104 px con la letra real (lo decide `layout.js`); si no, queda a 6,4 px como los de dos líneas. Opción `highlightOneLine: 'small'`: siempre 6,4 px.
- **Colores del aro (18-11-2026; `src/ring-colors.js`):** las letras del aro (eslogan y nombre) van en blanco o café oscuro #3A221A, la de mayor contraste con el aro. La descripción del frente y el nombre del producto en el reverso van en el color del aro solo si llega a contraste 4,5 sobre el fondo #F8F3E8; si no, en café oscuro. Sin color en la ficha, el aro es el café de la marca (#6E421C).
- **Sin código de barras** (o con el último dígito mal): el espacio del código queda en blanco, sin borde ni texto; la etiqueta impresa nunca dice que falta algo (17-11-2026) y el aviso se ve en la app. Opción `missingBarcode: 'placeholder'`: el recuadro punteado con «SIN CÓDIGO» (como hasta la v0.7).
- **Párrafos del panel de ingredientes**, con 2 px entre ellos: INGREDIENTES (con ORIGEN en línea propia), CONTIENE (con PUEDE CONTENER en línea nueva), conservación, instrucciones de uso y texto adicional si los hay, ENVASADO POR (con la resolución sanitaria en la línea siguiente) y las fechas de elaboración y vencimiento para escribir o timbrar.
- **Nombre científico en cursiva** (23-12-2026; `src/scientific.js`): en INGREDIENTES, el género y la especie van en cursiva; «sp.», la «x» de un híbrido, el autor y los paréntesis, no («*Mentha* x *piperita* L.», «*Equisetum* sp.»). Solo se reconocen los nombres de una lista (los de `src/reference/plants.js` y otras especies de frutos secos, semillas, frutas e infusiones): así «(Harina integral)» o «Rosa mosqueta» no cambian, y un nombre que no está sale como está escrito. El género sale con mayúscula aunque la ficha lo tenga en minúscula (los ingredientes leídos de una bolsa se guardan en minúsculas). La letra es la cursiva de Roboto Condensed (`app/fonts/roboto-condensed-italic.woff2`, solo letras). Las etiquetas sin nombre científico no cambian, tampoco su clave.
- **Margen del texto:** con el borde recto todos los párrafos empiezan al mismo margen, a 1,44 mm del centro de la línea de corte. Con el escalón (`backEdge: 'step'`) vale la regla del 1 mm por párrafo: un párrafo empieza 1 mm más a la izquierda solo si cabe completo sobre el escalón; desde el primero que no, ninguno se corre.
- **Firma y código de barras** flotan a la derecha del texto; suben hasta que la cabeza del ícono de la firma quede a la altura del nombre del producto (si el nombre no llega a su columna o va arriba en una línea) o de la primera línea de ingredientes.
- **Sin tabla** (24-12-2026, [`back-no-table.js`](../src/template/back-no-table.js); infusiones y especias sin otros ingredientes, y productos que todavía no tienen datos): dos columnas en vez del lugar vacío de la tabla. A la izquierda, los textos y las fechas para escribir o timbrar; a la derecha, la firma y el bloque de redes, más grandes. Con código de barras, a la derecha van la firma y el código, como en las demás, y las redes quedan junto a las fechas. La letra es la más grande que cabe en los 39,8 mm: entre 1,5 y 1 vez la de las otras etiquetas. Las palabras cortas («de», «con», «y»…), los números y los nombres científicos no se separan de lo que acompañan al final de una línea. En una infusión, la preparación sale como «PREPARACIÓN: …» antes de la conservación.
- **Tabla nutricional** al ancho de su contenido: título, «Porciones por envase» en una fila completa, la porción junto a los encabezados «100 g | Porción», líneas de 0,75 px entre grupos y de 0,4 px dentro de cada grupo; la leyenda de parte comestible, si corresponde, dentro de la tabla.
- **Bloque de redes** (QR + SÍGUENOS + redes, siempre junto): bajo la tabla, pegado al borde derecho (el de la tabla) y con el QR hacia el borde, lo más arriba que quede sin chocar (2,6 px de la tabla, 4 px del texto y del código de barras); en dos líneas si cabe justo bajo la tabla (el espacio entre el QR y el texto baja de 5 a 2,5 px solo si hace falta, con 0,75 px de holgura), si no en tres. O al final del panel de ingredientes, si así el reverso queda más corto.
- **Nombre del producto:** en una línea arriba (la tabla baja si el nombre llega a ella) o arriba dentro del panel de ingredientes, lo que deje el reverso más corto.

La plantilla mide las 44 variantes (nombre × ubicación del bloque de redes × espacio QR → texto) y se queda con la más corta; en empate, la primera de [`VARIANTS`](../src/template/back.js) (nombre en una línea, bloque bajo la tabla, espacio de 5 px). Una etiqueta sin tabla prueba antes las dos columnas, con 26 tamaños de letra del más grande al más chico, y solo si el texto es muy largo (unos 30 ingredientes) gana una de las 44, con el panel de ingredientes a todo el ancho.
