# uos-viewer

Visor de referencia del formato **Unified Oral Scene** (`.uos`), Layer 1: visualización y
medición manual, **sin inferencia**.

Abre un contenedor `.uos` **sin saber nada de quién lo escribió**: lee el manifiesto,
resuelve los assets por prioridad de carga, y baja de la red sólo lo que va a enseñar. Es
el punto de que UOS sea un formato y no *el formato de alguien*.

```bash
npm install
npm run dev          # arrastra un .uos a la ventana, o dos para verlos lado a lado
npm test             # los tests del lector (ver más abajo)
npm run sintetico    # escribe casos inventados en casos-sinteticos/, para abrirlos
npm run catalogo     # vuelve a sacar los nombres de la ficha de las tablas del formato (ver más abajo)
```

## Cómo se ve: un paciente que no existe

![La arcada del caso de ejemplo girando en el visor, en modo oscuro](docs/medios/ejemplo-orbita.gif)

Es un paciente simulado: así, enseñar el visor no obliga a enseñar a ningún paciente. Su `.uos` lo ha
escrito el programa de verdad, [agentic-smart-health](https://github.com/ANFAIA/agentic-smart-health),
como el de cualquier caso: ha recibido un escaneo, un CBCT, cinco fotos, un informe y una ficha.

| Es de verdad | Es inventado |
|---|---|
| **La forma de las coronas y de la encía.** Son escaneos de personas, de [Poseidon3D](https://zenodo.org/records/15608906), un conjunto público. La arcada de arriba y la de abajo son de dos personas distintas | **Las raíces, el hueso y el CBCT.** Los hace un [simulador](https://github.com/ANFAIA/agentic-smart-health/blob/develop/docs/research/registro-simulado.md) |
| | **El color.** El programa lo saca de las fotos, y las fotos están hechas por ordenador |
| | **El informe y la ficha**, escritos para esto |
| | En la segunda visita, **la encía cicatrizada** donde estaba la pieza 26 |

Lo demás lo ha puesto el programa, también lo que está mal:

- **El número de cada diente** lo pone un
  [modelo](https://github.com/ANFAIA/agentic-smart-health/blob/develop/docs/research/modelo-fdi-abierto.md), y acierta
  los quince. Aprendió de Poseidon3D, pero no de estas dos arcadas.
- **El borde con la encía de la 17 y la 28 no salió así solo.** El programa avisó de que no lo veía claro, y se ha
  puesto el que marcó el clínico que numeró el conjunto. El contenedor lo dice.
- **El color de seis de los quince dientes no está medido**: la 17 y de la 24 a la 28. La foto del lado izquierdo no
  encajaba con claridad en el escaneo, así que el programa la rechazó, y ninguna otra los enseña enteros. Llevan la
  mediana de los demás, y en el odontograma su barra es gris. En la segunda visita le pasa también a la 23.
- **El CBCT se coloca solo sobre el escaneo.** Aquí se sabe cuál era su sitio, porque el paciente es
  inventado: se aparta 0,2 mm de mediana, y 0,5 en el peor punto. En una persona eso no se sabe.
- **«Raíces» lleva también algún trocito de hueso**, junto a las puntas, con el número del diente de al
  lado. Es alrededor del 1 % de los puntos. Al elegir ese diente, se ven con él.

| Modo oscuro | Modo claro |
|---|---|
| ![Vista frontal en modo oscuro, con el panel «Qué se ve»](docs/medios/ejemplo-visor-oscuro.png) | ![La misma vista en modo claro](docs/medios/ejemplo-visor-claro.png) |
| **Pieza 11 aislada** desde el odontograma, con su ficha | **Vista oclusal** |
| ![La pieza 11 aislada y su ficha clínica](docs/medios/ejemplo-pieza-11.png) | ![Vista oclusal de la arcada superior](docs/medios/ejemplo-oclusal.png) |

Las capas, una a una: con encía, sin ella, las raíces, el hueso y la pieza 11 aislada, con el resto en
gris. Con el hueso salen también los dientes de abajo, porque el CBCT coge las dos arcadas.

![Las capas del render, una a una](docs/medios/ejemplo-capas.gif)

Un paseo por el visor: la arcada y sus capas, la pieza 16 con los cortes del CBCT, la ficha, el contenedor,
dos visitas a la vez, el modo claro y el inglés.

![Un paseo por el visor con el paciente simulado](docs/medios/ejemplo-demo.gif)

**Vídeo** (21 s, con rótulos): [`docs/medios/ejemplo-recorrido.mp4`](docs/medios/ejemplo-recorrido.mp4).

El contenedor pesa 126 MB y no está en el repositorio. El de las dos visitas, que sale más abajo, se ha
hecho juntando dos, porque el programa escribe una visita por fichero. Los GIF y el vídeo se hacen
fotograma a fotograma, no grabando la pantalla: así el orden de los splats está asentado en cada uno. Quien
use estas imágenes tiene que citar el conjunto: ver [Licencia](#licencia).

## Con luz y brillo

Un botón enseña la superficie del escaneo iluminada como en una foto de clínica: el esmalte húmedo, con
brillo, y la encía más mate. **El modelo siguen siendo las gaussianas.** Un caso se abre siempre con ellas, y
la luz se pide cada vez. Al ir y volver no se pierden la cámara, la pieza elegida ni las capas.

![La misma vista en los dos modos: a la izquierda, las gaussianas; a la derecha, con luz y brillo](docs/medios/ejemplo-luz.png)

Es el mismo paciente simulado: quien use la imagen tiene que citar de dónde sale ([Licencia](#licencia)).

**No es una foto, y la pantalla lo dice** mientras está puesta:

| Es del caso | Lo pone el visor |
|---|---|
| **La forma**: la malla que midió el escáner, en `scene/scene.glb` | **La luz**: dos focos grandes, uno a cada lado, que se mueven con la cámara |
| **El color**: el que llevan sus gaussianas, sin aclararlo ni saturarlo | **El brillo**, y la película de saliva en la que se refleja |

**Un diente mirado de frente da su tono medido.** De frente, ni la luz ni el brillo tocan el color. De lado, la
luz lo oscurece y el brillo le suma blanco. Leído de los píxeles en el caso de ejemplo, el tercio medio de las
doce piezas con color se aparta 0,9 de mediana de lo que declara el contenedor, y 1,6 en la peor. Son unidades
ΔE00, la distancia de color de la norma CIE: 1 es, más o menos, lo que empieza a notarse.

**Con las gaussianas, esos mismos dientes se ven más claros**: 13,5 de mediana. El relieve que escribe el
emisor suma luz a lo que mira de frente. Eso se corrige en el fichero, no al dibujar: el emisor escribe todo
el color más oscuro, para que de frente se vea el medido en cualquier programa, y declara en `color_gain`
cuánto hay que subirlo para leerlo. El visor lo usa al colorear la malla y el STL. Sin esa clave, como en el
caso de ejemplo, lee el color tal como está.

**Lo que no está medido se dice igual que antes.** Una pieza sin color declarado lleva el tono general que le
dan sus gaussianas, y su barra sigue en gris en el odontograma. Un caso sin apariencia va en el marfil neutro de
siempre. A cada pieza la colorean sólo sus gaussianas; donde no llega ninguna, lleva el color de al lado sin
salirse de la pieza, y «Qué se ve» cuenta cuántos vértices son: 513 de 85.731 en el caso de ejemplo.

**Las raíces y el hueso siguen siendo gaussianas del CBCT**, porque el escáner no los ve:

- **Las raíces, cada una a su profundidad**: la superficie tapa las que tiene detrás. El CBCT trae el diente
  entero, y su corona cae casi donde la del escáner. Mientras no asome más de 1,5 mm se ve la del escáner, que
  mide mejor.
- **El hueso, siempre detrás.** Es un velo sin borde, y el CBCT trae también los dientes de la otra arcada: si
  fuera por delante, cambiaría el color del escaneo.

**Cómo está hecho.** Sin dependencias ni ficheros de fuera. La luz es una tabla que se calcula al arrancar
(`src/app/Luz.ts`), y la superficie, una malla con su shader (`src/app/Superficie.ts`). El color de cada vértice
sale del cálculo con el que se regenera el STL (`src/uos/ColorMalla.ts`), en un Worker que termina al acabar.
Empieza solo al abrir el caso y tarda unos dos segundos, así que al pulsar suele estar listo.

**Lo que cuesta.** El paquete crece 16 kB, que son 5 kB comprimidos. Girando el caso de ejemplo en una RTX
5070, los dos modos van a los 60 fotogramas por segundo del navegador: dibujar uno cuesta unos 3 ms con luz y
unos 4 con las gaussianas.

**Límites:**

- Si el `.uos` no trae la malla del escaneo, no hay botón. Con dos visitas, tienen que traerla las dos.
- Un diente no da sombra sobre otro. En los huecos oscurece la oclusión que escribe el emisor.
- Las piezas se eligen sobre las gaussianas, también con la luz puesta.

## Español e inglés

La interfaz está en **español y en inglés**, con el selector ES | EN junto al interruptor de
tema. Sin elección guardada abre en español si el navegador está en español, y en inglés si
no. La elección se recuerda (`localStorage`, clave `uos-viewer:idioma`), y `index.html` la
aplica antes de la primera pintura.

- **Los textos van junto a la componente que los pinta** (`src/app/ui/idioma.tsx` explica
  el patrón): cada una declara su `es` y su `en`, y el compilador obliga a que tengan las
  mismas claves.
- **Se traduce la interfaz, no los datos.** Ids, métodos y notas del emisor salen tal como los trae
  el contenedor. Los hallazgos del informe sí tienen nombre en los dos idiomas, porque son códigos de
  una lista cerrada: el código sale al pasar por encima. Y las vistas guardadas, si su id es de los que
  fija el formato (`view.oclusal`, `view.pieza_24`…), porque dice qué enseñan. Lo que no esté en esas
  listas sale como viene.
- **Los reparos y errores del lector salen en español** en los dos idiomas: los escribe
  `src/uos`, que no se toca. Van marcados con `lang="es"`.

## La interfaz es React; el render no

React (19, en `src/app/ui/`) pinta **sólo** la interfaz: barra, esquinas, modales,
odontograma y ficha. El render sigue siendo three imperativo —`Escena`, `Splats`,
`Apariencia`, `Regenera`— detrás de una sola costura, `src/app/Visor.ts`, que React crea en
un efecto y libera en su limpieza. No hay react-three-fiber, y `src/uos/` no sabe que React
existe.

- **El lienzo lo crea el `Visor`, no JSX.** Cada montaje trae un `<canvas>` nuevo: un lienzo
  cuyo contexto se perdió devuelve ese mismo contexto perdido a `getContext`.
- **`Visor.dispose` lo suelta todo**: bucle, `DropInViewer` y sus workers de ordenación,
  geometría, la superficie con luz y el Worker que la colorea, destino del picking, controles, vigía del
  tamaño y el contexto (`forceContextLoss`).
  Cerrar el modal del contenedor termina el worker de regeneración si sigue calculando, y cerrar
  el caso termina el de los cortes del CBCT.
- **`StrictMode` se queda puesto** porque su doble montaje es la prueba. En desarrollo,
  `__uosDiagnostico()` en la consola cuenta contextos WebGL y workers vivos. Medido con un
  caso real: al arrancar, 2 contextos creados, 1 perdido, **1 vivo**; un segundo `Visor`
  con el contenedor cargado sube a 2 contextos y 2 workers, y tras su `dispose` vuelve a
  **1 y 1**. Con dos visitas lado a lado es lo mismo: 2 y 2, y **1 y 1** al quedarse con una. La luz no
  lo cambia: se dibuja en el mismo contexto, y el Worker que la prepara termina solo. El contador no entra en
  el build de producción.

## Qué lo separa de un visor cualquiera

**No recibe una lista de ficheros: recibe un contenedor y lo interroga.**

Un `.uos` es un ZIP **sin comprimir** con el directorio central al final, y eso no es un
detalle de empaquetado: es lo que permite leer el índice —unos pocos KB— y bajar **un asset
suelto** sin traerse el caso entero. Sobre un caso real con CBCT, leer un corte de la serie
son unos KB frente a los 299 MB del contenedor.

`ZipReader` implementa esa lectura por rangos contra tres orígenes —HTTP, un `File` que el
usuario arrastra, o el disco en Node— detrás de una interfaz de dos métodos. Y falla
ruidosamente donde el spec lo exige:

- **`manifest.json` tiene que ser la primera entrada física.** Es la identificación
  positiva del formato; la extensión del fichero no prueba nada.
- **Sólo STORE.** Un `.uos` con entradas deflate rompe el acceso aleatorio, que es el
  motivo de que el formato sea un ZIP y no un tar.
- **El servidor tiene que honrar `Range`.** Si responde `200` en vez de `206` está mandando
  el fichero entero: se falla, porque el caller creería bajar 4 KB de índice y estaría
  bajando cientos de megas, y sólo se notaría en la factura.
- **ZIP64 se detecta y se declara.** Todavía no se soporta, y leer un contenedor de más de
  4 GB con los campos de 32 bits daría offsets truncados: entradas apuntando a mitad de
  otro fichero, sin error.

## Versiones y nombres del formato

El visor conoce **UOS 0.4** y mira `uos_version` antes que nada:

- **Una versión anterior** (0.2, 0.3) se abre igual, con sus nombres traducidos.
- **Una menor posterior** se abre y se avisa: lo que haya añadido no se enseña.
- **Una mayor posterior no se abre.** El peligro no son los campos que no se conocen, sino los
  que sí se conocen y han cambiado de significado: se leerían mal sin que nada fallara.

Con las extensiones hace lo que pide el spec: la que está en `extensions_used` y no conoce se
nombra y se deja sin leer; la que está en `extensions_required` y no conoce impide abrir.

La 0.4 cambió los nombres de sus perfiles, esquemas y extensiones, y nada de lo que significan.
**La equivalencia está en un solo sitio**, `src/uos/Identificadores.ts`, con la misma regla que
el lector de referencia:

| Nombre | Se lee como el de la 0.4 |
|---|---|
| `uos-*`, `uos_*` | es el de la 0.4 |
| `histora-*`, `histora_*` | sólo si el contenedor declara la **0.3** |
| `ash-*`, `ash_*` | siempre: son de antes del formato, y este visor ya los aceptaba |

En una 0.4 un `histora-*` es el identificador de otro, así que no se pinta ni se interpreta:
sale nombrado en los reparos. El panel **Contenedor → Formato** enseña la versión, las
extensiones y cada nombre traducido. El nombre del modelo de `derived/` no se traduce: es lo que
el emisor dice de su modelo, no un nombre del formato.

## Cortes del CBCT de la pieza elegida

Al pulsar un diente salen, junto a su ficha, los tres cortes del CBCT que pasan por él: axial,
coronal y sagital, de 50 × 50 mm. **Son para consultar, no para diagnosticar**, y el panel lo dice.
En un móvil no caben al lado de la ficha: van encima, y se desplazan con ella.

![Los tres cortes de la pieza 16 del caso de ejemplo, junto a su ficha](docs/medios/ejemplo-cortes.png)

**De dónde salen los píxeles.** Del propio `.uos`, si lleva la serie. Si el manifiesto la declara
externa, que es lo normal, de la carpeta DICOM que abre el usuario. La carpeta se lee en el
navegador y no sale del equipo.

**Sólo se enseña lo que coincide con el manifiesto** (`src/uos/Serie.ts`), corte a corte:

- Cada corte se reconoce por su `sop_instance_uid`, y su `sha256` tiene que ser el declarado.
- Si el fichero cambió pero sus píxeles no (`pixel_data_sha256`), se enseña y se dice. Es lo que
  pasa al anonimizar una serie.
- La huella de los píxeles no cubre la posición ni la escala de grises. Por eso la cabecera se
  coteja además con el sidecar del volumen, y un corte que ahora dice otra cosa no se enseña.
- Si ningún corte de la carpeta es del caso, se dice y no se enseña nada. Los cortes de aire no
  cuentan: son iguales en dos pacientes del mismo aparato.

**Dónde se corta.** El centro de la pieza es la mediana de las gaussianas que llevan su código. Va
del marco en el que se dibuja al del CBCT por la inversa de las registraciones declaradas
(`Marcos.ts`), y sin un camino no hay cortes. **Esa colocación falla del orden de milímetros** y casi
nunca la ha comprobado una persona: el panel lo dice junto a la imagen, con el residuo que declara
la registración.

**Nunca se interpola donde no hay corte.** Hay CBCT que llegan con cortes sueltos. El axial es
siempre un corte de verdad, el más próximo, y el panel dice a cuántos milímetros está. En el
coronal y el sagital cada corte ocupa su altura y su grosor, y los huecos salen rayados. Rayado y no
negro, porque negro es aire medido.

![La misma serie sin parte de los cortes: los huecos salen rayados](docs/medios/ejemplo-cortes-sueltos.png)

**Lo que no hace, a propósito:**

- **No mide.** Ni regla, ni densidades, ni ángulos. Sólo hay una barra de escala.
- **No da unidades Hounsfield.** Un CBCT no está calibrado en ellas: se enseñan sus grises, con
  nivel y ancho ajustables.
- **No enseña ni registra datos del paciente.** El lector DICOM (`src/uos/Dicom.ts`) salta todas las
  etiquetas menos unas pocas técnicas, así que el nombre no llega ni a la memoria del panel. Tampoco
  se enseña el nombre de ningún fichero abierto.

**Qué series lee**: cortes sueltos en axial, en gris y de 16 bits, sin comprimir o en JPEG sin
pérdida (`1.2.840.10008.1.2.4.70` y `.57`), que es como llegan muchos equipos. Lo demás (JPEG 2000,
JPEG-LS, RLE, varios cortes en un fichero) se nombra y no se enseña. El descompresor
(`JpegSinPerdida.ts`) es propio porque la biblioteca que se probó, `jpeg-lossless-decoder-js` 2.1.2,
se equivoca **sin avisar** con imágenes válidas de otros codificadores. El propio da los mismos
píxeles que `pydicom` en los 879 cortes de dos series reales.

Todo esto va en un Worker, que lee sólo los cortes a ±25 mm de la pieza: uno o dos segundos en un
caso real.

## Dos visitas, lado a lado

Un `.uos` puede traer varias visitas (`visits[]`), y dos ficheros pueden ser de la misma persona. En
los dos casos el visor enseña dos a la vez, la más antigua a la izquierda:

- **Un contenedor con varias visitas** se abre ya con las dos últimas.
- **Dos ficheros** se sueltan a la vez en la ventana, o se abre uno y se pulsa «poner otro al lado». En un
  móvil ese botón no está, porque dos modelos no caben.

![Las dos visitas del caso de ejemplo con la pieza 16 elegida. En la segunda falta la 26](docs/medios/ejemplo-dos-visitas.png)

Cada visita tiene su lienzo, su fecha, sus capas y su ficha. Las cámaras se mueven juntas y la pieza
elegida es la misma en las dos. El odontograma es uno, con cada casilla partida en dos mitades. Los
dos lienzos miden siempre lo mismo y las dos cámaras están a la misma distancia: así un diente no
parece mayor en una visita sólo por el encuadre.

**Si están alineadas lo dice el contenedor, no el visor.** Cada escaneo tiene su propio marco, así que
dos visitas son dos marcos:

| | Qué hacen las cámaras | Qué se lee encima |
|---|---|---|
| Una registración declarada une los dos escaneos | miran al mismo punto de la boca | con cuál, su residuo y si alguien la ha verificado |
| Nadie la ha declarado | cada una parte de su propia vista guardada, y desde ahí giran a la vez | que **no están alineadas** |

Que dos marcos se llamen igual no une nada: todos los ficheros de un emisor usan los mismos nombres, y
dentro de un contenedor el spec da por falso que dos visitas compartan marco. Por eso **dos ficheros
no salen nunca como alineados**.

![Dos ficheros abiertos a la vez, con el aviso de que no están alineados](docs/medios/ejemplo-dos-ficheros.png)

**Lo que no hace, a propósito:**

- **No las superpone.** Lo único que cruza de un lienzo a otro es la cámara (`src/app/Pareja.ts`), y el
  `Visor` se niega a cargar un contenedor con varias visitas si no se le dice cuál.
- **No dice qué ha cambiado.** Ni milímetros, ni mapas de color, ni una lista de diferencias. Eso ya
  sería una función de producto sanitario.
- **No da por hecho que sean de la misma persona.** Compara el `subject` de los dos ficheros. Si no
  coincide, avisa en rojo. Si coincide, pide que se compruebe: el seudónimo lo pone el emisor, y nada
  impide que se lo ponga igual a dos pacientes.

**Límites:**

- Se ven dos visitas a la vez, no más. Con tres o más, cada lado tiene un desplegable.
- Los cortes del CBCT salen con una sola visita a la vista («ver sólo ésta»).
- Una visita sin nada que dibujar, como unas fotos o un informe, no se ofrece.
- Sin registrar, sólo se ofrecen las vistas que guardan las dos, y se emparejan por id o por nombre
  porque el formato no dice cuáles son la misma. Si no hay ninguna, cada visita sale encuadrada por su
  cuenta, y se dice.

## La ficha del caso y lo que le falta

Un `.uos` puede traer `clinical/record.json` (extensión `uos_record` 1.0): por qué viene el paciente, su
salud, cómo está cada diente, los tratamientos y lo que se le pide al laboratorio. Lo escribe una
persona. Si viene, sale una esquina más, «Ficha del caso». Si no, el visor queda como estaba.

**El visor sólo la lee.** Ni calcula, ni completa, ni opina.

![La ficha del caso de ejemplo: para qué se envía, qué le falta y lo que dice](docs/medios/ejemplo-ficha.png)

**Arriba, para qué se envía y qué falta.** Para qué se envía lo dice el contenedor. Si calla, el panel lo
dice y añade para qué se comprobó la ficha, que no es lo mismo. De lo que falta, primero va lo que
bloquea el envío, luego lo que sólo avisa y al final lo que no se pudo comprobar, porque depende de una
pregunta que nadie contestó. Cada hueco dice de qué diente o de qué encargo es, de cuál de los
diagnósticos o de los medicamentos si hay varios, y quién lo pide. La lista no es del visor: la calculó
el programa que escribió el caso. Es una **propuesta que ningún dentista ha revisado**, y encuentra
huecos, no errores. El panel lo dice.

**Debajo, los datos por grupos**, cada uno con quién lo puso (dentista, higienista…, nunca un nombre) y
cuándo. «No tiene alergias» y «nadie se lo preguntó» son lo contrario para quien trata al paciente, así
que cada estado tiene su signo, su palabra y su borde, además del color:

| | Qué quiere decir |
|---|---|
| ∅ no lo tiene | se preguntó o se miró, y no lo tiene |
| ? no se sabe | se preguntó y nadie supo contestar |
| … no se preguntó | nadie lo preguntó ni lo miró |
| □ en blanco | nadie ha contestado. Estas preguntas salen plegadas al final de cada grupo |

**En la tarjeta de cada diente** la ficha tiene su propio bloque, aparte del informe y de lo que propuso
un modelo. Lo que se dijo de toda la boca o de su zona va señalado como tal. De lo que falta de ese
diente, cada línea dice si bloquea o sólo avisa. Y si de un diente la ficha no dice nada, el bloque lo
dice: no quiere decir que esté sano.

![La tarjeta de la pieza 16: arriba, lo que dice el informe, y debajo, en su bloque, lo que dice la ficha](docs/medios/ejemplo-ficha-pieza.png)

**Cuándo no se enseña ni un dato.** El texto de `conventions` fija el signo de la encía: positivo es
retirada. Con otro texto, el mismo número puede querer decir lo contrario, y la norma obliga a rechazar
la ficha. Tampoco se enseña si es de otra versión, si no tiene la forma del formato o si su huella no es
la del manifiesto. Con el visor servido por http, salvo en `localhost`, el navegador no calcula huellas:
la ficha no se puede comprobar, y tampoco se enseña. Se dice por qué, en el panel y en los reparos, y el
resto del caso se abre igual.

**Lo que se enseña con cuidado:**

- **Un texto sin revisar sale plegado**, y avisa de que puede nombrar a alguien. Lo mismo con cualquier
  cosa escrita a mano que no se reconoce. Todo se pinta como texto, nunca como HTML.
- **Una anotación personal** no debería viajar. Si aparece, no se enseña y se avisa. Igual con lo que
  propuso un modelo, que va en `derived/`.
- **Una nota sin su escala** no se enseña: un 2 de movilidad no es lo mismo en todas. La norma no la
  admite, y el resto de la ficha se lee igual.
- **Un fichero que el caso no declara** no se nombra: su nombre puede llevar el del paciente.
- **Un campo que este visor no conoce** sale con su nombre tal cual, y se dice que no lo conoce.

**Los nombres de los campos y de los valores salen de las tablas del formato**, no están copiados a mano.
`npm run catalogo -- /ruta/a/agentic-smart-health` las lee y escribe `src/uos/catalogo-ficha.json`, que no
se edita. Lo que la tabla le dice a quien rellena la ficha se queda fuera. Un signo que no se explica solo,
como el `*` de una revisión de encías, se explica al lado del valor que lo lleva. Los nombres de los grupos en
español sí están en el visor, porque las tablas sólo los traen en inglés. Y en inglés una opción sale con su
código (`implant crown`), que es lo único que hay.

**Lo que no hace, a propósito:**

- **No busca huecos.** Los apunta el programa que escribe el caso, antes de enviarlo. Si a él se le pasó
  uno, el visor no lo echa de menos.
- **No enseña los códigos** de `vocabulary` (SNOMED CT, LOINC…), porque nadie de terminología los ha
  revisado, ni pone enlaces a quien pide cada dato: de esta página no se sale.
- **No junta la ficha con el informe.** Si dicen cosas distintas de un diente, se ven las dos.

**Límites:**

- Hay una ficha por contenedor. Con dos visitas, en la otra se dice que no es la suya, también en la
  esquina, que no cuenta los datos ni los huecos.
- Una pieza que la segmentación no trae no se puede elegir, así que lo suyo se lee en el panel.

## Estado frente al §11 del spec

Lo implementado es el **§11.1 (pipeline de carga)** y los pasos **1 y 3 del §11.2**. Lo
demás está por hacer y aquí queda escrito cuál es cuál, para que nadie lo dé por hecho.

| §11 | Estado |
|---|---|
| `UosLoader`: manifiesto, `load_priority`, carga perezosa | **sí** |
| `uos_version` y extensiones: avisar de lo que no se lee, o no abrir | **sí** |
| `ZipRangeReader` (HTTP / `File` / disco) | **sí** |
| Verificación `sha256` por asset, a petición | **sí** |
| Sacar un asset al disco, verificando el hash antes (§8: export ⇒ obligatoria) | **sí** |
| Grafo de marcos: los que no conectan con el canónico se declaran | **sí** |
| Colocar una capa en el marco de la escena con las registraciones declaradas | **sí**, el campo CBCT (`Marcos.ts`) |
| Vistas guardadas (§7): aplicar una a la cámara | **sí** |
| Assets-directorio (serie DICOM): un corte suelto por rango | **sí** |
| Sidecar del volumen (§5.2) | **sí**: con él se coteja la cabecera de cada corte |
| **1. Mesh pass** — geometría opaca, material clínico neutro | **sí**, cuando se pide, y con el color del caso ([luz y brillo](#con-luz-y-brillo)) |
| **2. Volume pass** — raycast contra `Texture3D`, presets CBCT, depth-aware | no |
| **3. GS pass** — splats por capa, encendibles | **sí** · densidad aditiva + apariencia rasterizada (ver abajo) |
| **4. Overlays** — MPR, clip planes, mediciones, anotaciones | **en parte**: los tres cortes de la pieza elegida, sin moverlos ni medir |
| Picking semántico → código FDI, con resaltado de la pieza | **sí**, por gaussiana (`region_id`) |
| Timeline dual, entre visitas: la misma vista en dos, lado a lado | **sí**, sin calcular diferencias |
| Ficha del caso (`clinical/record.json`, extensión `uos_record`) | **sí**, sólo leerla |
| Timeline dual, dentro de una sesión: cursor de señal | no |
| MPR sincronizado · deep-links | no |
| `SignalLoader` · `DerivedLoader` | no |
| `raw.zst` del volumen (`fzstd`) | no |

### La malla no es lo que se abre

El §11.2 empieza por geometría opaca, con las gaussianas encima. Aquí es al revés: lo que se abre es el campo
gaussiano, que es lo que aporta este formato, y la malla de `scene.glb` sólo se ve con el botón de
[luz y brillo](#con-luz-y-brillo). Un `.uos` que no traiga gaussianas de las coronas lo dice en «Qué se ve», y
si trae la malla señala el botón.

El picking tampoco usa la malla, porque un contenedor puede no traerla: hay un **pase de selección sobre las
propias gaussianas**. Se redibuja el píxel bajo el cursor con el código FDI como color y con profundidad
encendida, así que gana la gaussiana más cercana a la cámara. El código sale de la columna `region_id`
de la capa de apariencia, y el sidecar declara lo que es — `measured: false`, vocabulario
ISO-3950, «vecino más cercano» — para que unas etiquetas de inferencia no se lean como
medidas. Ver `Splats.piezaEn`.

### Dos rasterizadores, porque son dos físicas

El §11.2 pide un solo GS pass. Aquí hay dos caminos, y la razón es el dato:

- **Campo de densidad** (`uos-twin/1.0`) → sprites aditivos propios, en `Splats.ts`.
  Composición por suma, sin ordenar. El porqué está abajo.
- **Apariencia** (`uos-gs-appearance/1.0`) → **`@mkkellogg/gaussian-splats-3d`**, que es lo
  que el spec nombra en §11.2 paso 3, en `Apariencia.ts`.

**Por qué la apariencia necesita el rasterizador de verdad, medido.** Es 3DGS: mezcla
alfa, que **no** es conmutativa. Y el entrenamiento reparte la imagen entre unas pocas
gaussianas opacas y decenas de miles de «neblina» — mediana de alfa **5/255**, con sólo el
17,9 % por encima de 32/255. Dibujando sprites sin ordenar, esa neblina multiplica por
`(1−α)` lo que tiene delante *y* lo que tiene detrás: la superficie se borra a sí misma y
queda polvo. Además un splat es una **elipse** —la proyección de la covarianza 3D— y el
sprite era un círculo de radio `scale_0`, con una anisotropía mediana de 2,5× y de 48,6× en
el percentil 95.

Se monta como `DropInViewer`, un `THREE.Group` colgado de nuestra escena, para que la
cámara siga siendo de `Escena`: las vistas guardadas del §7 traen su `up` medido.

El rasterizador admite como mucho 32 escenas, y cada pieza es una. Si una dentición no
cabe, las piezas más pequeñas **se funden con la encía**: se dibujan, pero no se pueden
aislar, y un aviso las nombra.

**Al pulsar una pieza, el resto pasa a gris** y ella conserva su color: en modo oscuro un
gris algo más apagado que la pieza, y en claro un gris claro, casi blanco, porque sobre el
beige un gris oscuro pesaba más que la pieza pulsada. Antes el resto sólo
bajaba de opacidad, y no se distinguía: una corona son miles de gaussianas superpuestas, y
aunque cada una deje pasar más luz, juntas siguen tapando casi lo mismo. El rasterizador
sólo expone visibilidad y opacidad por escena, así que el gris se injerta en su shader de
vértices como un uniform más por escena (`Gris.ts`). Si una versión nueva de la biblioteca
cambia ese shader, el injerto no encaja, el visor vuelve a apagar con la opacidad y lo
avisa en la consola. Un test comprueba las anclas contra la biblioteca instalada. Sigue sin
dibujarse un borde: el contorno de un diente cae en el margen gingival, que es justo lo que
interesa mirar.

**Y la pieza pulsada se ve entera, con su raíz**, aunque la capa de raíces esté quitada
(`DienteEntero.ts`). El mismo número la encuentra en las dos medidas: la corona es la del escáner, que
mide mejor, y del cuello hacia la raíz van las gaussianas del CBCT que llevan ese número. Van todas y
ninguna más: si el modelo se lo puso a un trozo del diente de al lado, también se ve. Las demás raíces
pasan a gris, y al soltar la pieza todo vuelve a como estaba.

El cuello es, en cada dirección alrededor del diente, hasta dónde llega la corona del escáner. De ahí
hacia el borde no se dibuja el CBCT, porque asomaría por los lados y a través de la otra. Donde el escáner
no trae corona, se ve lo que traiga el CBCT.

Lo que pone el visor es cómo se ve esa raíz: más opaca que en su capa, en marfil y con relieve, que
sale de hacia dónde cae la densidad. Por eso sus gaussianas sí se ordenan, de la más lejana a la más
cercana. La encía, si está puesta, tapa la raíz.

**Y la cámara va a la vista que el emisor guardó para esa pieza, sin pegarse.** El emisor la encuadra
al ras del diente, y tan cerca las gaussianas son manchas. Si abarca menos de 40 mm de alto, el visor
se aleja hasta ahí (`Caso.entreVecinas`): el diente sale nítido y entre sus vecinos. Y como el emisor mira
a la corona, si se ve también la raíz la cámara sube o baja hasta el centro del diente entero.

**Y `Splats` conserva la geometría de la apariencia, invisible**, para dos cosas que el
rasterizador no da: la caja de encuadre y el pase de selección contra `region_id`. El
rasterizador reordena las gaussianas por dentro, así que un índice suyo no es el nuestro.

En ese pase contestan también las raíces que se ven: pulsar una elige su diente. Cuentan detrás de todas
las coronas, que es como se ven, menos la del diente elegido, que va en su sitio. La encía, si está quitada,
no cuenta: el clic la atraviesa.

### El paso de densidad es ADITIVO, y no es un atajo

El 3DGS de facto pinta apariencia —color con armónicos esféricos, opacidad aprendida— y su
mezcla alfa **exige ordenar cada gaussiana por profundidad en cada fotograma**. Lo que este
contenedor trae es otra cosa, y lo declara en su sidecar `.gs.json`: `density` es **sigma**,
atenuación medida por el CBCT, y no hay color en ninguna parte.

Un campo de densidad se compone **sumando**, que es lo que hace un rayo al atravesarlo
(Beer-Lambert). Y sumar es conmutativo: no hay que ordenar nada. Por eso este paso cabe en
un fichero (`src/app/Splats.ts`) en vez de en una biblioteca — no es una simplificación que
se pague en calidad, es que la física del dato es más simple que la de una foto.

Dos consecuencias que van escritas en el panel al lado de cada interruptor:

- **el color de cada capa es falso color**, para distinguir dos capas encendidas a la vez.
  No significa tejido ni densidad, y no se puede medir encima;
- **la opacidad es sigma reescalada por una ganancia de visualización**, porque una sigma
  normalizada cae casi entera bajo el suelo de 1/255 del rasterizador y sin ella la capa se
  ve negra. La ganancia es de display y no viaja al artefacto.

Un `.ply` cuyo sidecar declare otro perfil **no se pinta**: sus columnas se llaman igual y
no significan lo mismo, así que dibujarlo daría una imagen plausible y falsa. Se salta
diciéndolo.

**Dos capas llevan densidad y no se leen igual** (`Capas.densidadDe`). En la que midió el CBCT, cada
gaussiana lleva el gris de su sitio. En la ajustada a ella, el gris de un sitio es lo que suman las que lo
cubren: leída al revés sale casi el doble, o la mitad. «Contenedor» lo dice de cada una en una línea, con los
grises entre los que va. Sale de su descriptor (`density`) o, si es de antes y no lo trae, de su perfil. Si los
dos no coinciden, queda en los reparos.

**Y la limitación grande, medida: el campo llega DIEZMADO y por eso se ve como puntos.**
El `cbct-agent` siembra σ = medio vóxel en cada eje —(0,075, 0,075, 0,225) mm sobre un vóxel
de 0,15 × 0,15 × 0,45—, que es correcto. Pero el volumen trae ~12 M de vóxeles de tejido
duro contra un tope de 1,5 M, así que submuestrea con `occupied[::9]` **sobre un array en
orden raster**: se come ocho de cada nueve a lo largo de un solo eje. Medida la separación
entre gaussianas consecutivas dentro de una fila, **1,35 mm en el 73 % de los casos**, con
σ = 0,075 en ese eje — o sea **σ/separación = 0,056**. Sondeado dentro del hueso más denso,
el campo va de 1,21 en el centro de una gaussiana a 0,016 entre ellas: **rizado del 99 %**.

No es una nube: son planos densos separados 1,35 mm. Y **no es el precio de que el dato sea
medido** — es que el submuestreo es anisótropo por construcción y σ no se reescala con él.
Se arregla diezmando en el espacio en vez de en el raster y escalando σ con el factor.

Lo que hace este visor mientras tanto es dibujar cada sprite inflado hasta el espaciado
medido de la nube —calculado con una rejilla espacial, validado contra un KD-tree con 0,0 %
de error—. Es un apaño, y encima corto: ese espaciado (0,212 mm) es la distancia al vecino
de OTRA fila, no el hueco real de 1,35 mm.

Los campos de los casos de prueba de hoy son rejillas de CBCT, y con ellas el apaño ya no se
queda corto: el espaciado se mide **eje a eje** y el splat cubre el **más separado**. Los dos
casos tienen 0,3 × 0,3 mm en el corte, pero 0,45 o 0,6 mm entre cortes. Con el vecino más
próximo (0,3 mm) quedaba una franja vacía entre corte y corte, y el hueso se veía rayado en
horizontal. El lado del splat es 2 × ese espaciado, porque su perfil es gaussiano: con el
lado igual al espaciado, a medio camino entre cortes el perfil ya ha caído al 13 %. Lo que
crece el splat se devuelve en alfa, con un exponente **medido** (1,4) y no el 2 del área. El
lienzo es de 8 bits, y por debajo de 1/255 la aportación se redondea a cero: con el 2, el
hueso de agosto recibía el 4 % de la luz que recibía antes. Con 1,4 recibe la misma en
agosto y el 117 % en noviembre. El hueso sale algo más suave en el corte, que es justo el
aspecto de cristal que se buscaba.

**La limitación que el spec ya reconoce y aquí también:** componer GS translúcido con
volumen translúcido no tiene solución exacta con dos pasadas independientes. Cuando llegue
el paso 2, la política de v1 será GS encima con opacidad global, y en vistas con volumen
activo el GS en modo *shell* con opacidad ≤ 0,5. Documentado, no escondido.

## Apariencia del render

Lo que se ve al abrir un caso: los splats 3DGS de la apariencia y el campo gaussiano del CBCT. La
superficie del escaneo va aparte, con su botón: ver [Con luz y brillo](#con-luz-y-brillo).

- **Fondo**: casi negro en modo oscuro y beige en claro, con un degradado radial suave
  (`Escena.ponFondo`). Es la «luz suave», y no ilumina nada: los splats no se sombrean, y
  el relieve sigue siendo el n·v del armónico de grado 1 que escribe el emisor. Por eso lo
  único que se puede suavizar sin tocar el color del paciente es el fondo.
- **Coronas**, por orden de preferencia, para cualquier contenedor:
  1. **Con apariencia 3DGS** (`KHR_gaussian_splatting` en `scene.glb` o
     `derived/appearance.glb`): su **color real** (`f_dc`, albedo). El tema no lo toca. El
     falso color por FDI (`Derivados.colorDe`) no se usa para pintar.
  2. **Sin apariencia pintada pero con compuesto CBCT + escáner** (`scene/composite.ply`, el
     mismo camino del §11.2 que el campo del CBCT): sus gaussianas con
     `source_modality = 1`, en `Escaner.ts`. Solo si el descriptor declara un perfil de
     medida (`uos-twin/1.0`) y `measured: true`. Un compuesto ajustado
     no se pinta como forma del escáner, y el panel dice por qué. Posición, escala y rotación son **forma
     medida** del escáner y se colocan con la registración declarada. El color es **marfil
     neutro de visualización** y la opacidad también es de visualización. `density` **no**
     se lee como opacidad: en el escáner vale 0, porque el escáner no mide atenuación. Se
     dibujan con el mismo rasterizador que la apariencia, porque son elipses opacas de
     superficie. Hay dos ajustes de display, y el panel los nombra:
     - Cada gaussiana se dibuja, como mínimo, del tamaño que hace falta para llegar a las que la
       rodean, **medido** en su zona. Con el que declara el emisor no se tocan. Y con uno igual para
       todas salían moteadas las zonas lisas, donde la malla tiene los vértices más separados.
     - El relieve sale de las normales que declara la malla de `scene.glb`, y solo si sus
       vértices caen uno a uno sobre esas gaussianas (≤ 0,001 mm). Si no se puede leer, se
       pierden el relieve y la numeración por malla, no las coronas.
  3. **Sin apariencia ni compuesto**: esas mismas gaussianas, sacadas de la malla del escaneo
     (`scene/scene.glb`), una en cada vértice. Es de donde las saca el emisor para escribir el
     compuesto, así que se ven igual y llevan los mismos números. Su tamaño lo pone siempre el visor.
  4. **Sin nada de eso**: solo se ve el CBCT.

  En cada caso «Qué se ve» dice qué falta. La numeración FDI **no se puede apagar**: es el
  índice con el que se lee un caso dental, y apagarla sólo quitaba la selección y el
  odontograma. Su fila lleva su Capa, su régimen y el hash de sus pesos tal como los declara
  su sidecar. Sale solo si alguna gaussiana dibujada tiene pieza. Para las coronas del
  escáner sale, por orden:
  1. Del `derived_seg` del **compuesto**, si numera alguna gaussiana del escáner. Se
     cuenta por `source_modality`, no se supone.
  2. Si no, del `derived_seg` de la **malla del escáner**. Se une a las gaussianas solo con
     la correspondencia uno a uno medida (≤ 0,001 mm en el canónico). `leeEtiquetas`
     comprueba además el marco y los hashes, y el orden contra el `source_positions_sha256`
     cuando el sidecar lo declara. Es la única que hay si salen de esa malla.

  Una columna `region_id` que el compuesto traiga por su cuenta, sin un `derived_seg` que la
  declare, no se usa. La frontera por pieza y el margen gingival salen de la segmentación
  que numera y, si ella no los declara, de la que sí lo haga. La ficha y el odontograma
  nombran siempre de qué `derived_seg` salen.

  El visor no infiere ninguna etiqueta: une un código que el contenedor ya trae y dice de
  dónde sale. En el caso de agosto, el del compuesto numera 236.261 gaussianas del CBCT y
  ninguna del escáner, así que la numeración sale de `seg_teeth` y el panel lo dice.
- **Hueso y raíces**: el campo **medido** del CBCT (perfil de gemelo, sin la columna
  `source_modality` del compuesto), en gris translúcido. Es tejido duro por encima del
  umbral del emisor, **no una segmentación de hueso**, y el panel lo dice. Se coloca con
  las registraciones que **declara** el manifiesto, compuestas hasta el marco de la escena. Si
  no hay camino, la capa no se dibuja, porque colocarla a ojo sería inventar un
  alineamiento. Si la cadena es *provisional* (§6: la calculó un programa y nadie la ha
  comprobado) se enciende igualmente y se dice al lado.
  - **Sale apagado si al CBCT le faltan cortes** (`Espaciado.mideCortes`): algún
    hueco entre cortes vecinos de al menos el doble del paso regular de la serie. Cada
    corte se dibuja bien, pero entre ellos no hay nada que dibujar. Ensanchar los splats
    hasta tapar los huecos sería inventar hueso donde no hay medida, así que el visor no lo
    hace: dice cuántos cortes hay, cuántos tendría la serie completa y el mayor hueco. En qué
    dirección van los cortes y a qué altura está cada uno lo dice el sidecar del volumen, no el
    campo: el campo sólo trae tejido duro, y un tramo sin hueso no es un corte que falte.
  - En oscuro **emite**: se suma (`dst + src`).
  - En claro **absorbe**: se multiplica (`dst · (1 − src)`). Es Beer-Lambert en forma de
    producto, como una radiografía.
  - Las dos composiciones son conmutativas, así que la decisión de no ordenar se mantiene.
- **Encía**: apagada por defecto, para que las coronas se lean como dientes y no como una
  arcada. La separa la numeración en uso: el código 0 es la encía **y todo lo que el modelo
  no asignó**, y el panel lo dice. Las piezas que no caben en el rasterizador van con ella.
- **Raíces**: las gaussianas del campo del CBCT que su `derived_seg` asigna a una pieza
  (código ≠ 0), en marfil de visualización, dentro del hueso. Un contenedor antiguo puede
  numerar solo el compuesto, que lleva esas mismas gaussianas con `source_modality = 0`:
  entonces salen de él, y se ven igual. Solo se dibujan si el contenedor las numera: en
  agosto son 236.261; noviembre no numera ninguna y la capa no aparece. Es el diente entero
  del CBCT, corona incluida: por encima de la encía lo tapa el escáner. En oscuro no suman luz
  como el hueso: cada gaussiana tapa un poco lo que hay detrás con su marfil
  (`dst · (1 − α) + marfil · α`). Sumando, donde se cruzaban varias raíces salía una mancha
  blanca. Tampoco hay que ordenarlas, porque todas llevan el mismo marfil. En claro
  absorben en gris cálido y no en ámbar: el amarillo es del conducto, y ninguna otra capa puede llevarlo.
- **Conductos nerviosos**: amarillo reservado. **Ningún contenedor trae hoy esa capa**, y el
  visor (Layer 1) no la infiere. El panel lo dice en vez de callarlo. Dibujarla exige que
  el emisor la escriba primero.

El panel **«Qué se ve»** existe por una diferencia de procedencia que la imagen sola no
dice. Un render dental puede ser anatomía de referencia (un CBCT de otra persona ajustado a
una radiografía) y verse igual de convincente. Aquí las coronas son el escaneo intraoral de
este paciente, numeradas por un modelo (Capa 3), y el hueso y las raíces son su CBCT. El
panel se construye con lo que de verdad se dibuja.

## Lo que dice la segmentación, pieza a pieza

Los paneles son los de agosto. Sólo se ha añadido lo que permite leer los cambios del
segmentador desde entonces, y **todo sale del sidecar de cada `derived_seg`**: el visor no
sabe qué modelo se usó, sólo lo que el contenedor afirma.

- **Contenedor → Inferencia**: por cada segmentación se enseñan modelo, versión, pesos
  (`sha256` abreviado), régimen (Capa e `investigational`), qué asset indexa, piezas
  presentes, frontera por pieza y margen gingival. Lo que viene a `null` se enseña como
  «no declarado» y no se rellena: un modelo congelado sólo aparece aquí cuando el emisor
  escribe su versión y el hash de sus pesos.
- **Ficha de la pieza**: el aviso de `per_tooth_boundary` (la regla de
  `Derivados.avisoDeFrontera`, que ya tenía tests y había quedado sin usar desde que se
  quitó la malla). Debajo, el margen gingival de esa pieza en uno de tres estados:
  anclado al surco, sin surco claro o propuesto sin aplicar. Si falta `gingival_margin`,
  significa «no se ejecutó» y no «no movió nada».
- **Odontograma**: un `!` en las piezas cuyo recorte cae fuera del rango de experto.

Los motivos de la puerta de revisión ya estaban en «Clínico» y no cambian.

**Lo que corrigió una persona no sale a nombre del modelo.** Si el contenedor dice que alguien corrigió
el borde de un diente (`corrections`), su tarjeta lo cuenta debajo de qué modelo lo segmentó: con qué
papel, qué día y de dónde sale el borde nuevo. El número del diente sigue siendo del modelo, y también lo
pone. Si alguien cambió las etiquetas y no ha dicho cuáles, lo avisan todas las tarjetas. Que sean las que
escribió el modelo, o que no se pueda comprobar, sale sólo en «Contenedor».

**Cada valor del informe lleva pegado de dónde sale** (`ui/DeDondeSale.tsx`). Se abre y lo dice en palabras:
de qué original, con su id si el manifiesto lo declara y el principio de su huella; quién lo leyó o calculó, y
si fue con una regla fija o con un modelo; qué es, con su Capa; cuánto se fía el programa de que sea de ese
diente, que no es cuánto se fía del valor; y de qué día es. Lo que no viene se dice que no consta, y una clave
que el visor no conozca sale tal cual.

**Los valores clínicos que propuso un modelo van aparte.** Si el contenedor los trae
(`derived/clinical_NNN.json`, extensión `uos_clinical_inference`), la ficha de la pieza los pinta
en su propio bloque, con su Capa, el modelo y el documento del que salieron, y nunca dentro de lo
que dice el informe: un pH que un modelo dedujo no puede leerse como uno que alguien midió. Las
medidas que no son de una pieza salen igual, en «Clínico».

**El color de cada diente va también en ese bloque**, y dice otra cosa: lo midió un programa en una foto, y
qué píxeles son de qué diente lo puso un modelo. Los contenedores de antes lo traen con el informe, y ahí se
sigue enseñando. El odontograma y la arcada que se exporta lo leen de los dos sitios.

**Si una medida trae su error, sale con ella y dice de qué error habla.** El de precisión es cuánto cambia
el número al medirlo de otra forma, y no quiere decir que sea correcto. El de exactitud es cuánto se aparta
de una medida de referencia. «Se intentó calcular y no se conoce» y «nadie lo ha declarado» se dicen por
separado, y ninguna de las dos es un cero.

## Tests

Los tests corren contra `.uos` **de verdad**, porque lo único que no prueba un fixture
inventado es que un ZIP escrito por otra herramienta —con sus extras y sus cabeceras— se lea
bien. Los contenedores no se versionan (son datos clínicos), así que los tests **se saltan**
si no están en vez de fallar en el CI de quien clone el repositorio:

```bash
UOS_CORE=/ruta/a/core.uos UOS_VOL=/ruta/a/con-volumen.uos npm test
```

Dos de ellos cuentan los bytes pedidos y exigen que abrir el contenedor y leer un asset
cueste una fracción de su tamaño: es la prueba de que la lectura es de verdad por rangos y
no una descarga disfrazada.

El resto usa un **caso sintético** que se genera en memoria (`tests/sintetico/`): una arcada
hecha con fórmulas, sin datos de nadie, con todas las capas que el visor sabe leer. No es el de las
capturas, que es mucho más grande. El mismo
caso se escribe con los nombres de la 0.4, de la 0.3 y de antes del formato, y lo que se lee de
cada uno tiene que coincidir. `npm run sintetico -- carpeta` lo guarda en disco para abrirlo en
el visor:

- `sintetico.uos`, con su CBCT aparte en una carpeta DICOM y el borde de un diente corregido, y otro con
  el CBCT dentro y con cortes sueltos.
- Uno con dos visitas registradas entre sí, y el mismo sin registrar. En la segunda falta una muela.
- `sintetico-revision.uos`, esa segunda visita en un fichero aparte, para abrirla junto al primero.
- `sintetico-ficha.uos`, el primero con una ficha del caso inventada, enviado para una segunda opinión.

Todos traen la malla de su escaneo, para probar la luz, el color de cada diente y una medida con su error.

El generador escribe también esa serie DICOM (`tests/sintetico/dicom.ts`), con un
nombre de paciente inventado que los tests buscan en todo lo que sale del lector.

Con el repositorio del formato a mano, `UOS_FORMATO=/ruta/a/agentic-smart-health npm test` comprueba
además que los nombres de la ficha están al día con sus tablas, y lee las tres fichas de prueba del
escritor de referencia y su contenedor con el error de una medida y dos bordes corregidos. Del que trae
gaussianas saca los tres valores que el formato pide a cualquier lector: un sitio, su gris y el color de un
diente.

## Y qué NO es

No es `dental-3dgs-viewer`, que enseña el gemelo de un pipeline concreto consumiendo su
sidecar. Éste abre el `.uos` de cualquier emisor y sólo se fía del manifiesto.

Tampoco hace inferencia. Layer 1: lo que se ve es lo que alguien midió, y lo que salga de un
modelo vive en `derived/`, que es desmontable por diseño.

## Licencia

MIT. El formato es un borrador abierto; una implementación de referencia que no se pueda
copiar no sirve de referencia.

La letra de los títulos es Instrument Serif, con licencia SIL OFL 1.1. Va dentro del visor, en
`public/letra/`, con el texto de su licencia: al abrirlo no se le pide a ningún otro sitio.

**Las imágenes `docs/medios/ejemplo-*` tienen otra condición: hay que citar de dónde salen.** Las coronas y
la encía son de Poseidon3D, de Tibor Kubík y Michal Španěl, con licencia
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es). La cita que piden es ésta:

> T. Kubík y M. Španěl, *LMVSegRNN and Poseidon3D: Addressing Challenging Teeth Segmentation Cases in 3D
> Dental Surface Orthodontic Scans*, Bioengineering 11(10), 1014, 2024.
> [doi:10.3390/bioengineering11101014](https://doi.org/10.3390/bioengineering11101014). Datos:
> <https://zenodo.org/records/15608906>.

**Están modificadas.** De sus arcadas `000128` y `000101` se ha quitado el zócalo, se han juntado como si
fueran de una misma boca y se les ha añadido ruido de escáner, color, raíces y hueso. En la segunda visita
se ha quitado una muela.

## Compatibilidad del complete case de octubre de 2026

Lee las dos generaciones de la capa clínica: la de valores sueltos (`ash-clinical/1.0`) y la de
hoy (`uos-clinical/2.0`), que lleva valores con procedencia individual, alternativas y campos
ausentes. Un documento clínico no soportado se comunica sin interrumpir la visualización.

La apariencia puede estar en la escena original o en un GLB separado bajo
`derived/`. La regeneración conserva la identidad y el hash de ambas fuentes.
El panel Contenedor presenta el registro de fidelidad declarado por el emisor;
no valida evidencia ni acredita aptitud clínica.

Las etiquetas FDI pueden viajar como assets `derived_seg` separados, indexados
por gaussiana o por vértice. Se verifica su fuente, hash, recuento y, cuando existe,
el hash de posiciones antes de aplicarlas. La selección y el aislamiento muestran
la ficha clínica aunque las fronteras de la segmentación requieran revisión.
La exportación conserva las etiquetas inferidas y su procedencia.
