# La app (etapa 7f)

App web instalable (PWA) para registrar productos, leer las fotos del proveedor e imprimir las etiquetas. Está en
`app/` y usa el mismo código de `src/` que los scripts de Node. Sin compilación: Preact + htm (`app/vendor/`).

- **Pantallas:** Imprimir (la app abre aquí), Productos y Ajustes, con pestañas abajo en el teléfono y menú al costado
  desde 760 px de ancho. Todos los textos en `app/textos.js`; la marca y el nombre de la impresora salen de los datos de
  la empresa (`company.json` y `app.json`).
- **Datos:** en el dispositivo (IndexedDB, `app/js/datos/almacen.js`) y en una carpeta de OneDrive con los mismos
  archivos que usa Node: `company.json`, `products/<id>.json`, `marca/assets.json` y sus imágenes, más lo que agrega la
  app: `marca/descargas/` (opcional: los logos que se pueden bajar; ver «Logo para bajar»), `app.json` (opcional, p. ej. `{ "impresora": "Nombre de la impresora en Windows", "papel": "papel fotográfico autoadhesivo",
  "marcaImpresora": "epson" }`; se cambia en Ajustes → Impresora), `etiquetas/`, `registro/impresiones.json`,
  `para-imprimir/`, `fotos/<id>/`, `lecturas/<id>/` y `pedidos/<id>.json` (datos que alguien debe completar); opcional,
  `referencias/alimentos.json` (alimentos revisados propios, con el formato de `data/reference-foods.json`). La sincronización (`app/js/datos/onedrive.js`) sube lo cambiado y
  baja lo nuevo (consulta delta de Microsoft Graph).
  **Lo que se borra o cambia de nombre en OneDrive, u otro dispositivo elimina, sale también de la app (25-12-2026,
  0.13.0-beta.2):** cada archivo se sigue por su id, porque de lo borrado la consulta delta no dice en qué carpeta estaba
  (antes se reconocía por la ruta y quedaba para siempre). No se saca lo que se cambió en el dispositivo (se vuelve a
  subir) ni nada si falta la carpeta entera (también `company.json`). La primera vez, y cuando la marca de cambios vence,
  se pide la lista completa y sale lo que no viene en ella. test/onedrive.test.js lo prueba con un OneDrive de mentira que
  contesta con la forma que documenta Microsoft.
  **Primera vez:** si la carpeta de OneDrive no existe o está vacía, la app ofrece «Cargar los datos desde un archivo»:
  se elige la copia de la carpeta (.zip; `src/zip-read.js`) y la app la guarda y la sube (OneDrive crea la carpeta).
  Solo aparece con la carpeta vacía, así que no puede pisar datos.
- **Etiquetas:** cada etiqueta (una por presentación: producto + peso, y en una mezcla + variante) es un PDF vectorial
  que se hace una sola vez y queda en la carpeta de datos como `etiquetas/<clave>.pdf` y `etiquetas/<clave>.json` (la
  etiqueta en HTML, sus medidas y de qué presentación es), así que se sincroniza con el otro dispositivo. La clave
  (`src/app-label.js`) cambia si cambia algo de lo que sale en la etiqueta: los datos, la empresa, el contenido de las
  imágenes de marca o la plantilla (`LABEL_TEMPLATE_VERSION`; en las etiquetas sin tabla, también `NO_TABLE_VERSION`).
  Solo una etiqueta que no está hecha se le pide al
  servidor (`src/render/label-pdf.js`); al hacerse una nueva, se borra la anterior de esa presentación. La hoja la arma
  el dispositivo sin internet (`src/sheet/compose-pdf.js`, pdf-lib) con el mismo plan que `npm run sheet`. La vista
  previa usa la etiqueta hecha o, si no hay, la maqueta en el mismo dispositivo.
- **Etiqueta de respaldo (16-12-2026):** si el servidor falla, se acabó su límite o no hay internet, se imprime la
  etiqueta maquetada en el dispositivo (la hoja va como página, también en el computador; el PDF no está disponible). No
  se guarda: la próxima vez se vuelve a pedir la del servidor. Revisar lo dice en un solo aviso corto con «Intentar de
  nuevo» y «Ver el detalle» (la causa y lo que respondió el servidor). test/app-flujos.test.js comprueba que elige la
  misma variante y el mismo largo que la del servidor.
- **Un navegador para varias etiquetas:** el plan gratis de Cloudflare deja abrir uno cada 20 s y da 10 minutos al día.
  La app dice cuántas faltan (`quedan`) y el servidor deja el navegador abierto para la siguiente; la última lo cierra.
  Si hay que esperar, el servidor responde 429 con `code: "espera"` y los segundos, y la app reintenta sola (hasta 3
  veces); con `code: "limite_dia"` usa la de respaldo.
- **Etiquetas por adelantado:** `node scripts/preparar-etiquetas.mjs <carpeta> [ids…] [--rehacer] [--limpiar]` hace en
  este computador las etiquetas de todas las presentaciones de los productos activos (y de cada variante de una mezcla
  con ficha) con la misma clave y el mismo PDF que el servidor, y las deja en `<carpeta>/etiquetas/`; las que ya están
  no se repiten y `--limpiar` borra las que ya no corresponden. Se sube esa carpeta a OneDrive y la app las tiene sin
  internet. **Al cambiar la plantilla, subir `LABEL_TEMPLATE_VERSION`** (o solo `NO_TABLE_VERSION`, si cambia nada más que
  el reverso sin tabla; si no, quedan en uso PDF viejos) y volver a correr el script.
- **Listas de Imprimir y Productos (14-12-2026, `app/js/pantallas/lista.js`):** todos los productos en una sola lista
  alfabética y, al final y sin plegar, los que no se venden solos («Se usan en mezclas»; en Imprimir también se pueden
  imprimir). Arriba, «Buscar producto» siempre visible (filtra mientras se escribe, sin tildes ni mayúsculas y por cualquier
  parte del nombre: `app/js/buscar.js`; la ✕ que borra es propia desde el 24-12-2026, porque la del navegador es chica y solo
  se ve mientras se escribe). Si un producto tiene algo por revisar, su
  fila lleva ⚠ «Revisar» (48 px), que despliega una tarjeta bajo la fila con lo que falta y una acción: un texto que la
  norma no permite, datos de internet («Sacar fotos de la bolsa»), sin datos, datos leídos por confirmar o el primer aviso. En Productos, arriba,
  «Códigos de barras» y «Colores del aro» (antes en Ajustes, que lo avisa una vez), un cuadro con el resumen, uno por
  línea («2 con datos por confirmar», «20 con datos de internet», «9 sin datos»; no se toca) y, junto al buscador, **«Filtros»** (16-12-2026): se
  abre bajo el buscador; con un filtro puesto el botón queda relleno y suma una ✕ que lo quita. La pestaña Productos ya
  no lleva número. En Imprimir, cada fila lleva su peso («100 g ▾») a la izquierda de − y +.
- **18-12-2026 (0.11.0-beta.6):** «Filtros ✕» también en Imprimir; «Ir a imprimir» (y «Volver») vuelve a la pantalla
  de Imprimir de la que se vino en la misma posición, con la búsqueda, el filtro, la tarjeta «Revisar» abierta y las
  cantidades (`app/js/vuelta.js`, `ir(ruta, { comoEstaba: true })`); en una mezcla con pasas la pastilla dice
  «50 g | Pasas / rubias ▾» (dos líneas con letra Normal, en la fila de − y +; una línea y sola con letra Grande o Muy
  grande); un solo estilo de botón secundario (fondo blanco, borde verde grueso, texto verde en negrita); «Ej.: Argentina»
  en Origen; la receta en una fila («Almendras · 35 %», la «g» dentro del cuadro y la tabla al lado si cabe); en Revisar,
  «[Producto] usa datos de internet, que pueden no ser los de tu proveedor.» con «Sacar fotos de la bolsa». Las letras de
  la etiqueta en la app son los mismos archivos del servidor (Arial y Helvetica = Arimo, sin `local()`), guardados desde
  el principio para usarlos sin internet.
- **La etiqueta se puede imprimir siempre (23-12-2026, 0.11.0-beta.7):** un producto sin datos, una mezcla sin receta o con
  un ingrediente sin datos también se elige, se revisa y se imprime: la etiqueta sale con lo que haya y las partes sin
  dato no se imprimen (tampoco una tabla vacía ni una lista de ingredientes a medias). En Revisar, **un solo aviso** por
  etiqueta a la que le falta algo principal (ingredientes, tabla o datos de la tabla): «La etiqueta de X no cumple la
  norma: faltan los ingredientes, la tabla nutricional, los alérgenos y el origen.», con «Sacar fotos de la bolsa»,
  «Armar la receta» o «Completar», y el botón dice «Imprimir igual» (`faltaNorma` en `app/js/productos-info.js`). Si solo
  faltan líneas («Puede contener», «Origen», «Preparación» de una infusión), el aviso con «Completar» de siempre. Mientras
  no se sepa si lleva sellos, el eslogan es el que se permite con y sin sellos.
- **Agregar un producto solo con su nombre (23-12-2026, 0.11.0-beta.8; `app/js/nombres.js`):** «Agregar producto» sigue
  empezando por las fotos y, debajo, «¿No tienes la bolsa a mano?» lleva a una pantalla con un solo campo. El producto queda
  «Sin datos», con el primer color libre, 50 g sin código y la descripción del frente igual al nombre; «Deshacer» lo quita.
  Si ya hay uno con ese nombre (sin contar tildes ni mayúsculas) no crea otro: ofrece abrirlo. Si el nombre dice «mix»,
  «mezcla» o «surtido», pregunta quién la arma: la propia es una mezcla (se completa con la receta) y la que viene lista, un
  producto simple (con las fotos). «Cambiar nombre» usa el mismo campo y las mismas reglas; la descripción cambia con el
  nombre si decía lo mismo, y los ingredientes que la app puso por el nombre de una hierba se vuelven a mirar con el nuevo.
- **Agregar desde la búsqueda (24-12-2026, 0.11.0-beta.9):** si ningún producto calza con lo buscado (tampoco fuera del
  filtro) y hay 3 letras o más, la lista ofrece «Agregar «Nueces pecanas»»: abre la pantalla del nombre, con lo buscado ya
  escrito para confirmarlo. Desde Imprimir se vuelve a la lista con el producto a la vista, listo para elegirlo; desde
  Productos se abre su ficha.
- **Botón principal de las listas (24-12-2026, 0.11.0-beta.9; `BotonFlotante` en `app/js/marco.js`):** «Revisar e imprimir» y
  «Agregar producto» flotan abajo a la derecha, sobre las pestañas (`flota` en `Pantalla`). Arriba de todo y al final de la
  lista se ven con su texto; al bajar se contraen a «Imprimir» y el número de etiquetas o a «+». Sin nada elegido, el de
  Imprimir queda apagado: dice «Toca + en un producto» y, al bajar, «Imprimir 0», en el mismo lugar y del mismo tamaño que
  con etiquetas (0.11.0-beta.11); al tocarlo avisa qué falta. En las demás pantallas la acción sigue fija abajo (`fijo`).
  Un botón apagado, este o cualquier otro, es blanco con el borde continuo (0.11.0-beta.10); el segmentado queda para el −
  de una fila en 0, que es del mismo tamaño y forma que su +. Nada lleva el destello celeste con que Chrome de Android marca
  cada toque (0.11.0-beta.12): el toque se nota por lo que cambia en la pantalla.
- **Logo para bajar (24-12-2026, 0.11.0-beta.9; `app/js/pantallas/logo.js`):** si la carpeta de datos tiene imágenes en
  `marca/descargas/`, el logo de arriba se puede tocar y Ajustes muestra la fila «Logo». «Para redes sociales» es la imagen
  más grande de menos de 2000 px de lado y «Para la imprenta», la más grande desde 2000 px. En el teléfono, «Compartir» y
  «Guardar»; en el computador, «Descargar». Para cambiarlas basta con cambiar los archivos. Sin esa carpeta no se ve nada.
  Cada tarjeta muestra su propio archivo, con su forma, y al tocar la imagen se ve en grande y entero (`Visor`, desde la
  0.11.0-beta.10): una ventana `<dialog>` del navegador, que se cierra con la ✕, tocando afuera, con Escape o con «atrás».
- **Hierbas, infusiones y especias conocidas (23-12-2026, `src/reference/plants.js`):** si un producto sin datos se llama
  como una de ellas (nombre común completo o nombre científico), INGREDIENTES lleva el nombre y la especie («flor de
  Jamaica (Hibiscus sabdariffa)»), «Por confirmar», y va sin tabla. «sp.» si en el comercio se vende más de una especie con
  ese nombre; el nombre científico se imprime en cursiva (docs/plantilla.md). No se guarda nada hasta que la persona
  confirma o escribe algo (`src/working-record.js`). «Rellenar con datos
  de internet» no busca una tabla para ellas: dice que la norma no la pide y ofrece «Dejarla sin tabla». Un producto nuevo
  leído con ese nombre queda sin tabla si sus ingredientes son solo plantas.
- **Escribir los datos a mano (23-12-2026):** con más de 2 datos sin escribir, «Datos del producto» muestra un solo aviso
  («Faltan 11 datos») y la lista para escribirlos uno por uno. Al escribir los ingredientes se vuelve a calcular lo
  agregado (azúcar, grasa, sal), que decide los sellos, y los alérgenos que nombran quedan «Por confirmar» en «Contiene»
  si estaba vacío. Si después se leen fotos de la bolsa, lo escrito que la bolsa no dice se conserva.
- **Pedidos de la empresa (solo dev, 18-12-2026, `app/js/pedidos-dev.js`, `worker/pedidos.js`):** «Pedir que lo
  completen» además anota el pedido en el servidor (Cloudflare KV, enlace `PEDIDOS`, el mismo espacio en las dos copias);
  la app dev (y la local) lo pregunta al abrir y muestra «Pedidos de <marca> (N)» en Imprimir, con «Resuelto». Producción
  no muestra nada. Sin el enlace no se anota nada (el pedido sigue en `pedidos/` de OneDrive).
- **Cargar fichas (solo dev, 25-12-2026, 0.13.0-beta.1; `app/js/cargar-fichas.js`, `app/js/pantallas/cargar.js`,
  `src/product-transfer.js`):** en Ajustes de la app dev (y de la local), «Cargar fichas» abre un .zip con fichas de
  productos, sin descomprimirlo ni copiarlas a mano a OneDrive: toma las de su carpeta `products/` o, si no la tiene, todos
  sus .json. Antes de guardar muestra las que aquí están sin datos, las distintas (y qué cambia) y las que no están; las
  iguales solo se cuentan. Viene todo marcado, salvo un producto al que aquí le escribieron o leyeron datos y uno que en el
  archivo viene sin datos y aquí los tiene. **El archivo manda,** también en pesos, códigos y color del aro; lo que no dice
  de eso, de «Qué lleva la etiqueta» o de la última impresión queda como está aquí. Un archivo que no es una ficha, que
  viene repetido o cuya etiqueta la app no puede armar no se carga, y se dice cuál y por qué. Lo cargado se puede deshacer y
  sube solo a OneDrive; después se ofrece «Enviar a producción».
- **Enviar a producción (solo dev, 24-12-2026, 0.12.0-beta.2; `app/js/envios.js`, `app/js/pantallas/enviar.js`,
  `worker/envios.js`, `src/product-transfer.js`):** en Ajustes de la app dev (y de la local; hasta la 0.12, en Productos y con
  el nombre «Enviar a <marca>»), deja en camino los productos y los logos de `marca/descargas/` que se elijan (Cloudflare
  KV, el mismo enlace `PEDIDOS`). La app de producción los recoge sola al abrirse, al volver a ella y cada 5 minutos (con su
  carpeta sincronizada y solo en las listas de Imprimir, Productos y Ajustes, nunca mientras se revisa o se escribe algo):
  los guarda, los saca del servidor, da por resuelto el pedido de ese producto y avisa «Llegaron los datos de…». También
  publica un resumen de lo que tiene (nombre, si está sin datos y una huella de sus datos), con el que la app dev muestra
  qué falta allá, qué es distinto y qué cambia. **Nada de lo que la empresa cambió se pierde:** un producto se guarda solo si
  allá sigue como lo vio quien lo mandó (si lo cambiaron mientras tanto, no se toca y vuelve a salir en la lista de dev) y
  siempre conserva sus pesos, códigos, color del aro, lo elegido en «Qué lleva la etiqueta» y su última impresión. Hasta el
  primer resumen (con la v0.11 no hay), lo enviado espera y solo completa productos sin datos que se llamen igual. Las fotos
  del proveedor no viajan.
- **Infusiones y especias sin tabla (18-12-2026, RSA art. 115 b ii):** en Datos del producto y en «Qué lleva la etiqueta»,
  «Tabla nutricional»: «Lleva tabla», «Infusión» o «Especia» (`nutrition_exempt`). Sin otros ingredientes la etiqueta va
  sin tabla; con la tabla del proveedor va igual (voluntaria) y se puede quitar. Una infusión pide su «Preparación». La
  app avisa si un texto habla de salud o de dosis (diurético, depurativo, adelgaza, cura, alivia, «tazas al día»…), si
  aparece «sin azúcar añadida» (la app nunca la escribe) y, con los ingredientes de la bolsa (no con datos de internet),
  si algo se llama chocolate sin «manteca de cacao». Desde el 24-12-2026 (0.12.0-beta.2), el aviso de un texto va primero en
  la lista, en el producto y en sus datos, sale también en Revisar, dice qué texto es y por qué, y se arregla ahí mismo:
  «Quitar ese texto» (del destacado, con «Deshacer»), «Cambiar» (la preparación) o «Cambiar nombre».
- **«El proveedor no lo dice»:** el producto conserva ⚠ con «Cambiar» en la lista y en la ficha, sin sumar al resumen.
- **Completar al imprimir (16-12-2026):** si a una etiqueta le falta «Contiene», «Puede contener», «Origen» o la «Preparación» de una infusión, Revisar lo
  resuelve en la misma pantalla con «Completar»; y quien llega a un producto desde Imprimir ve «Ir a imprimir»
  (`app/js/vuelta.js`).
- **Datos de internet:** una ficha cuya tabla viene de una fuente de nivel 3 o 4 (USDA u otra marca; se reconoce por la
  fuente de la energía). Lleva la marca «Por revisar» pero no se cuenta como urgente; su ficha dice «Datos de internet»
  y ofrece «Sacar fotos de la bolsa». Al leer las fotos, la ficha toma los datos del proveedor (también si el nombre
  leído coincide) y la tabla de internet queda guardada en `nutrition_reference`. En «Revisa antes de imprimir», una línea
  por producto con datos de internet.
- **«Rellenar con datos de internet» (16-12-2026, `src/reference/`):** para un producto sin datos o con filas que faltan en
  la tabla (nunca cambia un dato del proveedor). Primero, la biblioteca de alimentos revisados (`data/reference-foods.json`,
  USDA SR28, dominio público; se rearma con `scripts/reference-foods.mjs`), que funciona sin internet. Si no está, el
  servidor busca en USDA FoodData Central y compara con Open Food Facts: se acepta si al menos otra tabla independiente,
  del mismo alimento y en la misma forma, no difiere más de 15 % (o 1,5 g); una copia idéntica no cuenta. Open Food Facts
  (ODbL) solo sirve para comparar: sus valores no se guardan. Sin consenso no se rellena: fotos de la bolsa o «Pedir que lo
  completen» (`pedidos/<id>.json`). El origen nunca se inventa; «Puede contener» toma lo que más declaran los otros
  productos de la empresa.
- **Receta de una mezcla (16-12-2026, `app/js/pantallas/receta.js`):** se escriben gramos y la app los pasa a porcentaje.
  Desde la ficha se guarda; desde Imprimir (en el peso, o en una mezcla sin receta) se puede usar solo esta vez, sin
  cambiar la ficha. Por ingrediente, la tabla del proveedor viene elegida y se puede usar la de internet (`table:
  "reference"`); los ingredientes, alérgenos y origen son siempre los de la ficha.
- **Imprimir:** con algo elegido, «Quitar todas» arriba de la lista (sin confirmación, con «Deshacer»). En «Revisa antes de
  imprimir», cada etiqueta aparece en la hoja apenas está lista; mientras tanto su lugar es un rectángulo gris con
  «Preparando…» (o «Falta» si no se pudo preparar) y se ve cuántas van listas. Un solo aviso por causa. Si la última
  hoja tiene espacio: «Quedan 2 espacios en la hoja 2» con «Agregar 2 de [último producto]» (los espacios se calculan con
  el largo de ese producto) y «Elegir otro producto». El botón dice «Imprimir desde el teléfono» o «Imprimir en este
  computador».
- **Imprimir desde el teléfono:** la app manda las hojas a la ventana de imprimir de Android, que necesita el
  complemento de la marca de la impresora (Epson Print Enabler, HP Print Service Plugin o Canon Print Service;
  `app/js/impresora-marcas.js`). La primera vez en cada teléfono, antes de la ventana de imprimir, aparece «Preparar este
  teléfono para imprimir»: instalar el complemento (con enlace a Play Store), activarlo en Ajustes › Impresión, quitarle
  el límite de batería y, en Xiaomi, el autoencendido. La marca del teléfono se reconoce sola (Chrome entrega el modelo:
  `navigator.userAgentData.getHighEntropyValues(['model'])`) y solo si no se reconoce se pregunta (Samsung, Xiaomi u
  otra); la de la impresora sale de `app.json` (si falta, se pregunta una vez y queda para toda la empresa). «Ya está
  listo» se guarda en el teléfono, para esa marca de impresora. Los mismos pasos están en el desplegable «¿La impresora
  no aparece o dice «no está disponible»?» y en Ajustes → Impresora. **Wifi:** si Chrome dice que el teléfono no está
  en wifi (`navigator.connection.type`), «Imprimir desde el teléfono» lo avisa arriba y el primer toque de «Abrir la
  ventana de imprimir» solo recuerda conectarse (el segundo abre igual); el wifi es además el primer punto de la ayuda.
  La app web no ve si la impresora responde.
- **Ajustes → Impresora:** marca de la impresora, nombre de la impresora en el computador, papel y, en el teléfono,
  «Preparar este teléfono para imprimir». Se guarda en `app.json` (con «Deshacer») y avisa que conviene una hoja de prueba.
  **Hoja de prueba de color** (`app/js/prueba-color.js`): los colores del aro de cada producto en tres intensidades
  (A la de ahora, B y C con el croma ×1,15 y ×1,3 en OKLab) y una etiqueta completa (la que tiene más sellos), con
  «Impresa desde: ☐ teléfono ☐ computador»; se imprime igual desde los dos para separar un problema de colores de uno
  del camino de impresión.
- **Código de barras (desde la ficha):** el código de cada presentación, con «Asignar el …» (el siguiente libre),
  «Pasar a otro producto» y «Quitar el código» (los mismos avisos de Códigos de barras).
- **Colores del aro (Productos → «Colores del aro»; también desde la ficha):** lista de los productos con su muestra y el
  nombre del color en palabras (`app/js/colores.js`); al tocar uno, una vista del aro, el color de ahora, los primeros
  colores libres de `ring_palette` y, plegados, los demás y «Otro color» (rueda de colores del sistema). Avisa si el color
  se parece al de otro producto (CIEDE2000 < 12; < 9 entre variantes de un mismo producto), si no se distingue del crema
  o si ninguna letra se lee, y cuántas etiquetas ya se imprimieron con el color anterior; plegados, los colores que ya
  usan otros productos. Un producto nuevo recibe el
  primer color libre. Reglas de la letra y del texto en color: `src/ring-colors.js`.
- **Productos sin datos** (`status: "pending"`): en la lista con ⚠ «Revisar»; se imprimen como los demás (ver «La
  etiqueta se puede imprimir siempre»); su ficha dice «Sin datos» y ofrece «Sacar fotos de la bolsa» y, al leerlas, el producto se completa con su nombre, color y presentación.
  Un producto nuevo cuyo nombre leído coincide con uno sin datos o con datos de internet lo completa en vez de crear otro.
- **Lectura de fotos:** siempre con los dos lectores (`app/js/lectura.js`): lo que coincide queda confirmado, lo que
  difiere queda «Dudoso» y lo leído por uno solo, «Por confirmar». Los datos críticos (alérgenos, filas obligatorias de
  la tabla, origen) que no estén confirmados y todo lo dudoso no salen en la etiqueta. Si el lector normal no está
  disponible, la lectura queda en espera y sigue sola.

## Probar en este computador

```bash
npm run app                         # http://localhost:8787/app/ — sin cuenta; «Ver con datos de prueba»
GEMINI_API_KEY=… npm run app        # con lectura de fotos real
```

El servidor local hace lo mismo que el de Cloudflare (PDF de cada etiqueta con Playwright y lecturas con la clave de
Gemini del computador), sin cuentas.

## Publicar (Cloudflare, gratis)

Dos copias: **dev** (lo último de `main`) y **producción** (la última versión etiquetada `vX.Y`: al crear la
etiqueta, `.github/workflows/produccion.yml` mueve la rama `produccion` a ella). Cada copia tiene su app, su servidor,
su clave de Gemini y su carpeta de OneDrive; en el teléfono quedan como dos apps («Nombre» y «Nombre DEV»).

**Números de versión (desde el 18-11-2026):** `package.json` dice hacia qué versión va `main`: en dev,
`0.10.0-beta.1`, `0.10.0-beta.2`… (Ajustes muestra además el commit). Para publicar: un commit que deja `0.10.0` (sin
`-beta`), la etiqueta `v0.10` sobre ese commit y, enseguida, `main` pasa a `0.11.0-beta.1`. Así producción muestra el
mismo número que su etiqueta y dev, el de la versión que viene. Ajustes lee la versión del entorno que escribe
`scripts/app-entorno.mjs`; no hay otro número escrito a mano.

**App (Cloudflare Pages, conectada al repositorio):** comando de compilación `node scripts/app-entorno.mjs`, carpeta
de salida `dist`, rama `main` (dev) o `produccion`. Variables de entorno del proyecto:

| Variable | Qué es |
|---|---|
| `APP_ENTORNO` | `dev` o `produccion` |
| `APP_NOMBRE` | nombre de la app en el teléfono (con dev se le agrega « DEV») |
| `APP_API` | dirección del servidor (el Worker de esa copia) |
| `MS_CLIENT_ID` | identificador de la app registrada en Microsoft |
| `APP_CARPETA` | carpeta de OneDrive con los datos, p. ej. `Empresa Gestión/Etiquetas` |

**Servidor (Cloudflare Workers, conectado al repositorio):** carpeta raíz del repositorio, comando
`npx wrangler deploy -c worker/wrangler.toml --env=""` (dev, rama `main`) o
`npx wrangler deploy -c worker/wrangler.toml --env produccion` (rama `produccion`). Usa Browser Rendering (plan
gratis: 10 minutos al día). Variables: `MS_CLIENT_ID`, `CUENTAS` (correos de las cuentas permitidas, separados por
coma), `ORIGENES` (dirección de la app, p. ej. `https://xxx.pages.dev`); secretos: `GEMINI_API_KEY` y, opcional,
`USDA_API_KEY` (gratis, https://fdc.nal.usda.gov/api-key-signup; sin ella solo se rellena desde la biblioteca).
Enlace opcional `PEDIDOS` (Cloudflare KV, un solo espacio para las dos copias; también para «Enviar a producción»): se crea una vez en el panel y su
identificador va en `worker/wrangler.toml` (arriba y en `[env.produccion]`); no es secreto.
**`keep_names = false` en `worker/wrangler.toml` es necesario:** la plantilla viaja como texto a la página del navegador y
wrangler le agregaba llamadas que ahí no existen (test/worker-bundle.test.js lo revisa). Los errores quedan en los
registros del Worker.

**Microsoft (OneDrive):** registrar una app en Microsoft Entra (portal de Azure, gratis; pide una cuenta de Azure) con
«Solo cuentas personales de Microsoft», plataforma **«Aplicaciones móviles y de escritorio»** (no «Aplicación de página
única»: así el servidor canjea el código y la sesión dura meses) y como direcciones de redirección las de las dos
copias de la app, terminadas en `/app/` (p. ej. `https://xxx.pages.dev/app/`). Permisos delegados: `User.Read`,
`Files.ReadWrite`, `offline_access`. Sin secreto de cliente.
